import { randomBytes, randomUUID } from "node:crypto";

import { inArray, or, sql } from "drizzle-orm";

import type { Db } from "../client";
import {
  auditEvents,
  invitations,
  invitationVenues,
  memberships,
  membershipVenues,
  organizations,
  outboxEvents,
  venues,
} from "../schema";
import { withTransaction, type Tx } from "../transaction";
import { insertAuthUser } from "./users";

// The two-tenant isolation harness (ADR-0005, ADR-0012, ADR-0022). Seeding
// runs as the owner inside the test's rolled-back transaction; `asTenant`
// and `asPlatform` switch to the same role and context as the runtime
// helpers, in a savepoint, so the test can go on afterwards.

/** Inserts an organization as the owner and returns its ID. */
export async function insertOrganization(
  executor: Db | Tx,
  name = "Test organization",
): Promise<string> {
  const [row] = await executor
    .insert(organizations)
    .values({ name })
    .returning({ id: organizations.id });
  return row!.id;
}

export interface SeededTenant {
  readonly orgId: string;
  /** The venue the staff member is scoped to. */
  readonly venueId: string;
  /** A venue outside the staff member's scope. */
  readonly secondVenueId: string;
  /** An admin of the organization (every venue). */
  readonly adminUserId: string;
  /** A staff member scoped to `venueId` only. */
  readonly staffUserId: string;
  readonly staffMembershipId: string;
  /** A pending staff invitation scoped to `venueId`. */
  readonly invitationId: string;
}

async function insertVenue(
  tx: Tx,
  orgId: string,
  label: string,
): Promise<string> {
  const [venue] = await tx
    .insert(venues)
    .values({
      orgId,
      slug: `tenant-${label}-${randomUUID().slice(0, 8)}`,
      name: { pl: `Lokal ${label}`, en: `Venue ${label}` },
      timezone: "Europe/Warsaw",
    })
    .returning({ id: venues.id });
  return venue!.id;
}

/**
 * Two organizations, each with two venues, one outbox event, an admin, a
 * staff member scoped to the first venue (ADR-0032), one audit entry by
 * the admin (ADR-0034) and a pending staff invitation scoped to the first
 * venue (ADR-0036).
 */
export async function seedTwoTenants(
  tx: Tx,
): Promise<{ a: SeededTenant; b: SeededTenant }> {
  const seed = async (label: string): Promise<SeededTenant> => {
    const orgId = await insertOrganization(tx, `Tenant ${label}`);
    const venueId = await insertVenue(tx, orgId, `${label}1`);
    const secondVenueId = await insertVenue(tx, orgId, `${label}2`);
    await tx.insert(outboxEvents).values({
      orgId,
      type: "test.event.recorded",
      aggregateType: "venue",
      aggregateId: venueId,
    });
    const adminUserId = await insertAuthUser(tx, `admin-${label}`);
    const staffUserId = await insertAuthUser(tx, `staff-${label}`);
    await tx
      .insert(memberships)
      .values({ orgId, userId: adminUserId, role: "admin" });
    const [staff] = await tx
      .insert(memberships)
      .values({
        orgId,
        userId: staffUserId,
        role: "staff",
        venueScope: "selected",
      })
      .returning({ id: memberships.id });
    await tx
      .insert(membershipVenues)
      .values({ orgId, membershipId: staff!.id, venueId });
    await tx.insert(auditEvents).values({
      orgId,
      actorKind: "member",
      actorUserId: adminUserId,
      action: "staff.membership.created",
      targetType: "membership",
      targetId: staff!.id,
    });
    const [invitation] = await tx
      .insert(invitations)
      .values({
        orgId,
        email: `invitee-${label}-${randomUUID().slice(0, 8)}@example.com`,
        role: "staff",
        venueScope: "selected",
        locale: "pl",
        tokenHash: new Uint8Array(randomBytes(32)),
        invitedBy: adminUserId,
      })
      .returning({ id: invitations.id });
    await tx
      .insert(invitationVenues)
      .values({ orgId, invitationId: invitation!.id, venueId });
    return {
      orgId,
      venueId,
      secondVenueId,
      adminUserId,
      staffUserId,
      staffMembershipId: staff!.id,
      invitationId: invitation!.id,
    };
  };
  return { a: await seed("a"), b: await seed("b") };
}

/**
 * Deletes what `seedTwoTenants` committed, for tests that commit their seed:
 * the users (their memberships and profiles go with them), the audit
 * entries, invitations, outbox events, venues and organizations.
 */
export async function deleteSeededTenants(
  db: Db,
  tenants: readonly SeededTenant[],
): Promise<void> {
  const orgIds = tenants.map((tenant) => tenant.orgId);
  const userIds = tenants.flatMap((t) => [t.adminUserId, t.staffUserId]);
  await purgeAuditEvents(db, { orgIds, actorUserIds: userIds });
  await db.execute(sql`delete from auth.users where id in ${userIds}`);
  await db.delete(invitations).where(inArray(invitations.orgId, orgIds));
  await db.delete(outboxEvents).where(inArray(outboxEvents.orgId, orgIds));
  await db.delete(venues).where(inArray(venues.orgId, orgIds));
  await db.delete(organizations).where(inArray(organizations.id, orgIds));
}

/**
 * Deletes the committed audit entries of `orgIds`, or of `actorUserIds`, for
 * tests that commit their seed. The append-only trigger (ADR-0034) is
 * disabled only inside this transaction, as a correcting migration would do;
 * only the table's owner can.
 */
export async function purgeAuditEvents(
  db: Db,
  {
    orgIds = [],
    actorUserIds = [],
  }: { orgIds?: string[]; actorUserIds?: string[] },
): Promise<void> {
  await withTransaction(db, async (tx) => {
    await tx.execute(
      sql`alter table app.audit_events disable trigger audit_events_no_update_delete`,
    );
    await tx
      .delete(auditEvents)
      .where(
        or(
          inArray(auditEvents.orgId, orgIds),
          inArray(auditEvents.actorUserId, actorUserIds),
        ),
      );
    await tx.execute(
      sql`alter table app.audit_events enable trigger audit_events_no_update_delete`,
    );
  });
}

class Rollback extends Error {}

/** Runs `fn` in a savepoint that is always rolled back, returning its result. */
async function inSavepoint<T>(tx: Tx, fn: (sp: Tx) => Promise<T>): Promise<T> {
  let result: T;
  try {
    await tx.transaction(async (sp) => {
      result = await fn(sp);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
  return result!;
}

/** Runs `fn` as `app_tenant`; `orgId` null means no tenant context. */
export function asTenant<T>(
  tx: Tx,
  orgId: string | null,
  fn: (sp: Tx) => Promise<T>,
): Promise<T> {
  return inSavepoint(tx, async (sp) => {
    await sp.execute(sql`set local role app_tenant`);
    await sp.execute(
      sql`select set_config('app.org_id', ${orgId ?? ""}, true)`,
    );
    return fn(sp);
  });
}

/** Runs `fn` as `app_user` (ADR-0030); `userId` null means no user context. */
export function asUser<T>(
  tx: Tx,
  userId: string | null,
  fn: (sp: Tx) => Promise<T>,
): Promise<T> {
  return inSavepoint(tx, async (sp) => {
    await sp.execute(sql`set local role app_user`);
    await sp.execute(
      sql`select set_config('app.user_id', ${userId ?? ""}, true)`,
    );
    return fn(sp);
  });
}

/** Runs `fn` as `app_platform`, without a tenant context. */
export function asPlatform<T>(tx: Tx, fn: (sp: Tx) => Promise<T>): Promise<T> {
  return inSavepoint(tx, async (sp) => {
    await sp.execute(sql`set local role app_platform`);
    return fn(sp);
  });
}

/** The Postgres error code of a failed query (drizzle wraps pg's error). */
export function pgErrorCode(error: unknown): string | undefined {
  const candidate = error as { code?: unknown; cause?: { code?: unknown } };
  const code = candidate?.cause?.code ?? candidate?.code;
  return typeof code === "string" ? code : undefined;
}

export const INSUFFICIENT_PRIVILEGE = "42501";
