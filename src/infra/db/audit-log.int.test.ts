import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { UnauditedPlatformWorkError } from "@/application/audit/audited-platform-work";
import { parseUserId } from "@/core/auth/identity";
import { parseOrgId } from "@/core/tenancy/ids";

import { createDb } from "./client";
import { auditEvents, outboxEvents } from "./schema";
import {
  deleteSeededTenants,
  makePlatformAdmin,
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
  try {
    await fn(tenants);
  } finally {
    await deleteSeededTenants(db, [a, b]);
  }
}

/**
 * The entries the test wrote: by its own actor, so neither the seed's nor
 * those of earlier runs on the same database (E2E commits real ones) count.
 */
async function entries(
  action: string,
  by: { userId: string } | { job: string },
) {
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
    .where(
      and(
        eq(auditEvents.action, action),
        "userId" in by
          ? eq(auditEvents.actorUserId, by.userId)
          : eq(auditEvents.actorJob, by.job),
      ),
    )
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
      expect(await entries(action, { userId: a.adminUserId })).toEqual([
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
      expect(await entries(action, { userId: a.adminUserId })).toEqual([]);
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
      await makePlatformAdmin(db, operator);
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
      expect(await entries(action, { userId: operator })).toEqual([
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
      expect(await entries(action, { job: "retention-sweep" })).toEqual([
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
      await makePlatformAdmin(db, a.adminUserId);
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
