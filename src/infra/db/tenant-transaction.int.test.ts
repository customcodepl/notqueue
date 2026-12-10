import { randomUUID } from "node:crypto";

import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

import { NotAMemberError } from "@/application/authz/errors";
import { parseUserId } from "@/core/auth/identity";
import { ALL_VENUES, selectedVenues } from "@/core/authz/venue-scope";
import { parseOrgId, parseVenueId, type OrgId } from "@/core/tenancy/ids";

import { createDb } from "./client";
import { withPlatformTransaction } from "./platform-transaction";
import { organizations, outboxEvents, venues } from "./schema";
import { withTenantTransaction } from "./tenant-transaction";
import {
  insertOrganization,
  purgeAuditEvents,
  seedTwoTenants,
  testDatabaseUrl,
  type SeededTenant,
} from "./testing";
import { withTransaction, type Tx } from "./transaction";
import { drizzleTenantUnitOfWork } from "./unit-of-work";

// One connection, so every transaction reuses the same pooled session.
const { db, pool } = createDb(testDatabaseUrl(), 1);
afterAll(() => pool.end());

async function session(tx: Tx) {
  const { rows } = await tx.execute<{ role: string; org: string | null }>(
    sql`select current_user as role, app.current_org_id() as org`,
  );
  return rows[0]!;
}

async function sessionUser(tx: Tx) {
  const { rows } = await tx.execute<{ user: string | null }>(
    sql`select app.current_user_id() as user`,
  );
  return rows[0]!.user;
}

describe("withTenantTransaction", () => {
  it("runs as app_tenant with the tenant set", async () => {
    const orgId = parseOrgId(randomUUID());
    expect(await withTenantTransaction(db, orgId, session)).toEqual({
      role: "app_tenant",
      org: orgId,
    });
  });

  it("leaves no role or tenant on the connection afterwards", async () => {
    await withTenantTransaction(db, parseOrgId(randomUUID()), session);
    expect(await withTransaction(db, session)).toEqual({
      role: "postgres",
      org: null,
    });
  });

  it("sets the user when given one, and clears it otherwise", async () => {
    const orgId = parseOrgId(randomUUID());
    const userId = parseUserId(randomUUID());
    expect(
      await withTenantTransaction(db, orgId, sessionUser, { userId }),
    ).toBe(userId);
    expect(await withTenantTransaction(db, orgId, sessionUser)).toBeNull();
    expect(await withTransaction(db, sessionUser)).toBeNull();
  });

  it("rejects an ID that isn't a UUID without connecting", async () => {
    // Nothing listens on port 1: a query would fail with a connection error.
    const unreachable = createDb("postgresql://x:y@127.0.0.1:1/none", 1);
    await expect(
      withTenantTransaction(unreachable.db, "org-1" as OrgId, session),
    ).rejects.toThrow("OrgId must be a UUID");
    await unreachable.pool.end();
  });
});

describe("withPlatformTransaction", () => {
  it("runs as app_platform without a tenant", async () => {
    expect(await withPlatformTransaction(db, session)).toEqual({
      role: "app_platform",
      org: null,
    });
  });
});

describe("drizzleTenantUnitOfWork", () => {
  it("commits the tenant's outbox events and rejects another tenant's", async () => {
    const own = parseOrgId(await insertOrganization(db));
    const other = await insertOrganization(db);
    const unitOfWork = drizzleTenantUnitOfWork(() => db);
    const event = (orgId: string) => ({
      type: "test.event.recorded",
      orgId,
      aggregateType: "test_aggregate",
      aggregateId: randomUUID(),
      payload: {},
    });
    try {
      await unitOfWork.run(own, (ctx) => ctx.outbox.append(event(ctx.orgId)));
      await expect(
        unitOfWork.run(own, (ctx) => ctx.outbox.append(event(other))),
      ).rejects.toMatchObject({ cause: { code: "42501" } });

      const rows = await db
        .select({ orgId: outboxEvents.orgId })
        .from(outboxEvents)
        .where(sql`${outboxEvents.orgId} in (${own}, ${other})`);
      expect(rows).toEqual([{ orgId: own }]);
    } finally {
      await db.delete(outboxEvents).where(eq(outboxEvents.orgId, own));
      for (const id of [own, other]) {
        await db.delete(organizations).where(eq(organizations.id, id));
      }
    }
  });
});

describe("drizzleTenantUnitOfWork.runAs", () => {
  const unitOfWork = drizzleTenantUnitOfWork(() => db);

  /** Seeds two committed tenants for `fn`, then removes everything it added. */
  async function withTenants(
    fn: (tenants: { a: SeededTenant; b: SeededTenant }) => Promise<void>,
  ) {
    const tenants = await withTransaction(db, seedTwoTenants);
    const { a, b } = tenants;
    try {
      await fn(tenants);
    } finally {
      const users = [
        a.adminUserId,
        a.staffUserId,
        b.adminUserId,
        b.staffUserId,
      ];
      // Memberships and their venues go with the users (cascade).
      await db.execute(sql`delete from auth.users where id in ${users}`);
      const orgs = [a.orgId, b.orgId];
      await purgeAuditEvents(db, { orgIds: orgs });
      await db.delete(outboxEvents).where(inArray(outboxEvents.orgId, orgs));
      await db.delete(venues).where(inArray(venues.orgId, orgs));
      await db.delete(organizations).where(inArray(organizations.id, orgs));
    }
  }

  it("gives an admin's work the actor with every venue", async () => {
    await withTenants(async ({ a }) => {
      const userId = parseUserId(a.adminUserId);
      const orgId = parseOrgId(a.orgId);
      const actor = await unitOfWork.runAs(
        userId,
        orgId,
        async (ctx) => ctx.actor,
      );
      expect(actor).toEqual({
        userId,
        orgId,
        role: "admin",
        venueScope: ALL_VENUES,
      });
    });
  });

  it("gives a scoped staff member's work only their venues", async () => {
    await withTenants(async ({ a }) => {
      const actor = await unitOfWork.runAs(
        parseUserId(a.staffUserId),
        parseOrgId(a.orgId),
        async (ctx) => ctx.actor,
      );
      expect(actor.role).toBe("staff");
      expect(actor.venueScope).toEqual(
        selectedVenues([parseVenueId(a.venueId)]),
      );
    });
  });

  it("refuses a user without a membership before the work runs", async () => {
    await withTenants(async ({ a, b }) => {
      const work = vi.fn();
      await expect(
        unitOfWork.runAs(parseUserId(b.adminUserId), parseOrgId(a.orgId), work),
      ).rejects.toThrow(NotAMemberError);
      expect(work).not.toHaveBeenCalled();
    });
  });

  it("refuses a disabled member", async () => {
    await withTenants(async ({ a }) => {
      await db.execute(
        sql`update app.memberships set status = 'disabled' where user_id = ${a.staffUserId}`,
      );
      await expect(
        unitOfWork.runAs(
          parseUserId(a.staffUserId),
          parseOrgId(a.orgId),
          async (ctx) => ctx.actor,
        ),
      ).rejects.toThrow(NotAMemberError);
    });
  });

  it("leaves no user or tenant on the connection afterwards", async () => {
    await withTenants(async ({ a }) => {
      await unitOfWork.runAs(
        parseUserId(a.adminUserId),
        parseOrgId(a.orgId),
        async () => undefined,
      );
      expect(await withTransaction(db, sessionUser)).toBeNull();
      expect(await withTransaction(db, session)).toEqual({
        role: "postgres",
        org: null,
      });
    });
  });
});
