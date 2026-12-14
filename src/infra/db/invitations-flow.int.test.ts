import { randomBytes } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  acceptInvitation,
  previewInvitation,
} from "@/application/invitations/accept-invitation";
import {
  AlreadyMemberError,
  InvitationClosedError,
  InvitationLimitError,
  InvitationPendingError,
} from "@/application/invitations/errors";
import {
  createInvitation,
  listInvitations,
  revokeInvitation,
} from "@/application/invitations/manage-invitations";
import type { AuthAdmin } from "@/application/ports/auth-admin";
import type { InvitationEmail } from "@/application/ports/invitation-mailer";
import { parseUserId, type UserId } from "@/core/auth/identity";
import { selectedVenues } from "@/core/authz/venue-scope";
import { MAX_PENDING_INVITATIONS } from "@/core/invitations/invitation";
import { parseInvitationLinkFragment } from "@/core/invitations/token";
import { parseOrgId, parseVenueId, type OrgId } from "@/core/tenancy/ids";

import { createDb } from "./client";
import { auditEvents, invitations, memberships, outboxEvents } from "./schema";
import {
  deleteSeededTenants,
  insertAuthUser,
  seedTwoTenants,
  testDatabaseUrl,
  type SeededTenant,
} from "./testing";
import { withTransaction } from "./transaction";
import { drizzleTenantUnitOfWork } from "./unit-of-work";

// Invitations end to end through the real tenant unit of work, with RLS, the
// audit log and the outbox; the auth admin and the mailer are fakes. The
// seed is committed, so concurrent acceptances run in real transactions.

const { db, pool } = createDb(testDatabaseUrl(), 4);
const tenants = drizzleTenantUnitOfWork(() => db);

let a: SeededTenant;
let b: SeededTenant;
let orgId: OrgId;
let admin: UserId;
const invitees: string[] = [];

beforeAll(async () => {
  ({ a, b } = await withTransaction(db, seedTwoTenants));
  orgId = parseOrgId(a.orgId);
  admin = parseUserId(a.adminUserId);
});
afterAll(async () => {
  // The invitees' memberships go with them (cascade), before the venues.
  if (invitees.length > 0) {
    await db.execute(sql`delete from auth.users where id in ${invitees}`);
  }
  await deleteSeededTenants(db, [a, b]);
  await pool.end();
});

async function newInvitee(): Promise<UserId> {
  const id = await withTransaction(db, (tx) => insertAuthUser(tx, "invitee"));
  invitees.push(id);
  return parseUserId(id);
}

/** `newAccount` is the user an acceptance without a session creates. */
function setup(newAccount: UserId | null = null) {
  const sent: InvitationEmail[] = [];
  const authAdmin: AuthAdmin = {
    findUserIdByEmail: () => Promise.resolve(null),
    createConfirmedUser: () =>
      Promise.resolve(
        newAccount
          ? { ok: true as const, userId: newAccount }
          : { ok: false as const, reason: "account_exists" as const },
      ),
  };
  const deps = {
    tenants,
    admin: authAdmin,
    mailer: {
      send: (email: InvitationEmail) => {
        sent.push(email);
        return Promise.resolve();
      },
    },
    randomBytes: (size: number) => new Uint8Array(randomBytes(size)),
  };
  const signIn = vi.fn(() =>
    Promise.resolve({
      ok: false as const,
      reason: "invalid_credentials" as const,
    }),
  );
  return {
    sent,
    create: createInvitation(deps),
    list: listInvitations(deps),
    revoke: revokeInvitation(deps),
    preview: previewInvitation(deps),
    accept: acceptInvitation({ ...deps, signIn }),
    link: () => {
      const parsed = parseInvitationLinkFragment(
        new URL(sent.at(-1)!.link).hash,
      );
      return { orgId: parseOrgId(parsed!.orgId), token: parsed!.token };
    },
  };
}

const terms = (email: string) => ({
  email,
  role: "staff" as const,
  venueScope: selectedVenues([parseVenueId(a.venueId)]),
  locale: "en" as const,
  inviteUrl: "http://127.0.0.1:3100/invite",
});

describe("invitations on the real database", () => {
  it("invites, previews and lists through RLS; another tenant sees nothing", async () => {
    const t = setup();
    const view = await t.create(admin, orgId, terms("flow-1@test.local"));
    expect(view.expiresAt.getTime() - Date.now()).toBeGreaterThan(
      7 * 24 * 3600 * 1000 - 60_000,
    );

    const preview = await t.preview(orgId, t.link().token);
    expect(preview).toMatchObject({
      organizationName: "Tenant a",
      role: "staff",
      venueNames: [{ pl: "Lokal a1", en: "Venue a1" }],
      email: "flow-1@test.local",
      accountExists: false,
    });
    const listed = await t.list(admin, orgId);
    expect(listed.invitations.map((i) => i.invitationId)).toContain(
      view.invitationId,
    );
    // B's organization ID with A's token finds nothing (ADR-0036).
    await expect(
      t.preview(parseOrgId(b.orgId), t.link().token),
    ).rejects.toThrow("Invitation not found");
    // B's admin can't list or revoke A's invitations.
    await expect(
      t.revoke(parseUserId(b.adminUserId), orgId, view.invitationId),
    ).rejects.toThrow("Not an active member");
  });

  it("accepts as the invitee: membership with venues, audit entry and events", async () => {
    const userId = await newInvitee();
    const t = setup(userId);
    const view = await t.create(admin, orgId, terms("flow-2@test.local"));
    await t.accept({ ...t.link(), identity: null, password: "invitee-1234" });

    const [member] = await db
      .select()
      .from(memberships)
      .where(eq(memberships.userId, userId));
    expect(member).toMatchObject({
      orgId,
      role: "staff",
      venueScope: "selected",
      status: "active",
    });
    const [row] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.id, view.invitationId));
    expect(row).toMatchObject({
      status: "accepted",
      acceptedBy: userId,
      membershipId: member!.id,
    });
    const audit = await db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.targetId, view.invitationId));
    expect(audit.map((e) => [e.action, e.actorUserId])).toEqual([
      ["staff.invitation.created", admin],
      ["staff.invitation.accepted", userId],
    ]);
    const events = await db
      .select({ type: outboxEvents.type })
      .from(outboxEvents)
      .where(eq(outboxEvents.aggregateId, member!.id));
    expect(events).toEqual([{ type: "staff.membership.created" }]);
    await expect(
      t.accept({ ...t.link(), identity: null, password: "invitee-1234" }),
    ).rejects.toThrow(InvitationClosedError);
  });

  it("makes one member out of two concurrent acceptances of one link", async () => {
    const userId = await newInvitee();
    const t = setup(userId);
    await t.create(admin, orgId, terms("flow-3@test.local"));
    const identity = { userId, email: "flow-3@test.local", sessionId: "s" };
    const results = await Promise.allSettled([
      t.accept({ ...t.link(), identity }),
      t.accept({ ...t.link(), identity }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    const rejected = results.find((r) => r.status === "rejected");
    expect(
      (rejected as PromiseRejectedResult).reason instanceof
        InvitationClosedError ||
        (rejected as PromiseRejectedResult).reason instanceof
          AlreadyMemberError,
    ).toBe(true);
    const rows = await db
      .select()
      .from(memberships)
      .where(eq(memberships.userId, userId));
    expect(rows).toHaveLength(1);
  });

  it("keeps one of two concurrent invitations of one address", async () => {
    const t = setup();
    const results = await Promise.allSettled([
      t.create(admin, orgId, terms("flow-4@test.local")),
      t.create(admin, orgId, terms("flow-4@test.local")),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    const rejected = results.find((r) => r.status === "rejected");
    expect((rejected as PromiseRejectedResult).reason).toBeInstanceOf(
      InvitationPendingError,
    );
  });

  it("doesn't pass the cap with concurrent invitations", async () => {
    // Organization B, so the other tests' invitations don't count.
    const t = setup();
    const bOrg = parseOrgId(b.orgId);
    const bAdmin = parseUserId(b.adminUserId);
    const bTerms = (email: string) => ({
      ...terms(email),
      venueScope: selectedVenues([parseVenueId(b.venueId)]),
    });
    const openInB = async () => {
      const { rows } = await db.execute<{ open: number }>(
        sql`select count(*)::int as open from app.invitations
            where org_id = ${b.orgId} and status = 'pending'`,
      );
      return rows[0]!.open;
    };
    // The seed's invitation is open already.
    for (let i = await openInB(); i < MAX_PENDING_INVITATIONS - 1; i++) {
      await t.create(bAdmin, bOrg, bTerms(`cap-${i}@test.local`));
    }
    const results = await Promise.allSettled([
      t.create(bAdmin, bOrg, bTerms("cap-x@test.local")),
      t.create(bAdmin, bOrg, bTerms("cap-y@test.local")),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    const rejected = results.find((r) => r.status === "rejected");
    expect((rejected as PromiseRejectedResult).reason).toBeInstanceOf(
      InvitationLimitError,
    );
    expect(await openInB()).toBe(MAX_PENDING_INVITATIONS);
  });
});
