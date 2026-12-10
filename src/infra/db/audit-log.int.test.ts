import { randomUUID } from "node:crypto";

import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { UnauditedPlatformWorkError } from "@/application/audit/audited-platform-work";
import { parseUserId } from "@/core/auth/identity";
import { parseOrgId } from "@/core/tenancy/ids";

import { createDb } from "./client";
import { auditEvents, organizations, outboxEvents, venues } from "./schema";
import {
  purgeAuditEvents,
  seedTwoTenants,
  testDatabaseUrl,
  type SeededTenant,
} from "./testing";
import { withTransaction } from "./transaction";
import {
  drizzlePlatformUnitOfWork,
  drizzleTenantUnitOfWork,
} from "./unit-of-work";

// The audit log through the units of work (ADR-0034, ADR-0035). The units of
// work commit their own transactions, so each test seeds committed tenants
// and removes everything afterwards.

const { db, pool } = createDb(testDatabaseUrl(), 1);
afterAll(() => pool.end());

const tenantUnitOfWork = drizzleTenantUnitOfWork(() => db);
const platformUnitOfWork = drizzlePlatformUnitOfWork(() => db);

async function withTenants(
  fn: (tenants: { a: SeededTenant; b: SeededTenant }) => Promise<void>,
) {
  const tenants = await withTransaction(db, seedTwoTenants);
  const { a, b } = tenants;
  const users = [a.adminUserId, a.staffUserId, b.adminUserId, b.staffUserId];
  const orgs = [a.orgId, b.orgId];
  try {
    await fn(tenants);
  } finally {
    await purgeAuditEvents(db, { orgIds: orgs, actorUserIds: users });
    await db.execute(sql`delete from auth.users where id in ${users}`);
    await db.delete(outboxEvents).where(inArray(outboxEvents.orgId, orgs));
    await db.delete(venues).where(inArray(venues.orgId, orgs));
    await db.delete(organizations).where(inArray(organizations.id, orgs));
  }
}

/** The entries written by the test, without the seeded ones. */
async function entries(action: string) {
  return db
    .select({
      orgId: auditEvents.orgId,
      actorKind: auditEvents.actorKind,
      actorUserId: auditEvents.actorUserId,
      actorJob: auditEvents.actorJob,
      targetType: auditEvents.targetType,
      targetId: auditEvents.targetId,
      payload: auditEvents.payload,
    })
    .from(auditEvents)
    .where(eq(auditEvents.action, action))
    .orderBy(auditEvents.id);
}

describe("the audit log in runAs", () => {
  it("records an entry by the member in the transaction's organization", async () => {
    await withTenants(async ({ a }) => {
      const action = "staff.invitation.created";
      const target = randomUUID();
      await tenantUnitOfWork.runAs(
        parseUserId(a.adminUserId),
        parseOrgId(a.orgId),
        (ctx) =>
          ctx.audit.record({
            action,
            target: { type: "invitation", id: target },
            payload: { role: "staff", venues: 1 },
          }),
      );
      expect(await entries(action)).toEqual([
        {
          orgId: a.orgId,
          actorKind: "member",
          actorUserId: a.adminUserId,
          actorJob: null,
          targetType: "invitation",
          targetId: target,
          payload: { role: "staff", venues: 1 },
        },
      ]);
    });
  });

  it("rolls the entry back with the work", async () => {
    await withTenants(async ({ a }) => {
      const action = "staff.invitation.revoked";
      await expect(
        tenantUnitOfWork.runAs(
          parseUserId(a.adminUserId),
          parseOrgId(a.orgId),
          async (ctx) => {
            await ctx.audit.record({ action, target: { type: "invitation" } });
            throw new Error("the action failed");
          },
        ),
      ).rejects.toThrow("the action failed");
      expect(await entries(action)).toEqual([]);
    });
  });

  it("refuses a malformed record before writing", async () => {
    await withTenants(async ({ a }) => {
      await expect(
        tenantUnitOfWork.runAs(
          parseUserId(a.adminUserId),
          parseOrgId(a.orgId),
          (ctx) =>
            ctx.audit.record({
              action: "invited",
              target: { type: "invitation" },
            }),
        ),
      ).rejects.toThrow(TypeError);
    });
  });
});

describe("the audit log in platform transactions", () => {
  it("records an operator's entries for any organization, or none", async () => {
    await withTenants(async ({ a, b }) => {
      const action = "platform.organization.viewed";
      const operator = parseUserId(a.adminUserId);
      await platformUnitOfWork.run(
        { kind: "operator", userId: operator },
        async (ctx) => {
          await ctx.audit.record({
            orgId: parseOrgId(b.orgId),
            action,
            target: { type: "organization", id: b.orgId },
          });
          await ctx.audit.record({
            orgId: null,
            action,
            target: { type: "organization" },
          });
        },
      );
      expect(await entries(action)).toEqual([
        expect.objectContaining({
          orgId: b.orgId,
          actorKind: "operator",
          actorUserId: operator,
          targetId: b.orgId,
        }),
        expect.objectContaining({ orgId: null, actorKind: "operator" }),
      ]);
    });
  });

  it("records a system job's entries", async () => {
    await withTenants(async ({ a }) => {
      const action = "gdpr.entry_data.anonymized";
      await platformUnitOfWork.run(
        { kind: "system", job: "retention-sweep" },
        (ctx) =>
          ctx.audit.record({
            orgId: parseOrgId(a.orgId),
            action,
            target: { type: "organization", id: a.orgId },
            payload: { entries: 12 },
          }),
      );
      expect(await entries(action)).toEqual([
        expect.objectContaining({
          orgId: a.orgId,
          actorKind: "system",
          actorUserId: null,
          actorJob: "retention-sweep",
          payload: { entries: 12 },
        }),
      ]);
    });
  });

  it("rolls back work that recorded nothing", async () => {
    await withTenants(async ({ a }) => {
      const before = await db
        .select({ id: outboxEvents.id })
        .from(outboxEvents)
        .where(eq(outboxEvents.orgId, a.orgId));
      await expect(
        platformUnitOfWork.run(
          { kind: "operator", userId: parseUserId(a.adminUserId) },
          (ctx) =>
            ctx.outbox.append({
              type: "test.event.recorded",
              orgId: a.orgId,
              aggregateType: "venue",
              aggregateId: a.venueId,
              payload: {},
            }),
        ),
      ).rejects.toThrow(UnauditedPlatformWorkError);
      const after = await db
        .select({ id: outboxEvents.id })
        .from(outboxEvents)
        .where(eq(outboxEvents.orgId, a.orgId));
      expect(after).toEqual(before);
    });
  });

  it("refuses a system job name that isn't kebab-case", async () => {
    await expect(
      platformUnitOfWork.run(
        { kind: "system", job: "Retention" },
        async () => 1,
      ),
    ).rejects.toThrow(TypeError);
  });
});
