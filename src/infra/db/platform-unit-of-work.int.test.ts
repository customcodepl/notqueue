import { and, eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

import { NotAPlatformAdminError } from "@/application/platform/errors";
import { parseUserId } from "@/core/auth/identity";
import { parseOrgId } from "@/core/tenancy/ids";

import { createDb } from "./client";
import { auditEvents } from "./schema";
import {
  deleteSeededTenants,
  makePlatformAdmin,
  seedTwoTenants,
  testDatabaseUrl,
  type SeededTenant,
} from "./testing";
import { withTransaction } from "./transaction";
import { drizzlePlatformUnitOfWork } from "./unit-of-work";

// The operator check in the platform unit of work (ADR-0039). The unit of
// work commits, so each test seeds committed tenants and removes them after.

const { db, pool } = createDb(testDatabaseUrl(), 1);
afterAll(() => pool.end());

const platform = drizzlePlatformUnitOfWork(() => db);
// Its own action, so the audit log test running in parallel never sees it.
const ACTION = "platform.operator_check.tested";

async function withTenants(fn: (a: SeededTenant) => Promise<void>) {
  const { a, b } = await withTransaction(db, seedTwoTenants);
  try {
    await fn(a);
  } finally {
    await deleteSeededTenants(db, [a, b]);
  }
}

function viewOrganization(tenant: SeededTenant) {
  return vi.fn(
    async (ctx: Parameters<Parameters<typeof platform.run>[1]>[0]) => {
      await ctx.audit.record({
        orgId: parseOrgId(tenant.orgId),
        action: ACTION,
        target: { type: "organization", id: tenant.orgId },
      });
      return "done";
    },
  );
}

/** The operator entries by `userId`; the seed adds one as a member. */
async function entriesBy(userId: string) {
  return db
    .select({ id: auditEvents.id })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.actorUserId, userId),
        eq(auditEvents.actorKind, "operator"),
      ),
    );
}

describe("drizzlePlatformUnitOfWork", () => {
  it("runs a platform admin's work", async () => {
    await withTenants(async (a) => {
      const operator = parseUserId(a.adminUserId);
      await makePlatformAdmin(db, operator);
      const work = viewOrganization(a);
      expect(
        await platform.run({ kind: "operator", userId: operator }, work),
      ).toBe("done");
      expect(await entriesBy(operator)).toHaveLength(1);
    });
  });

  it("refuses a user who isn't a platform admin before the work runs", async () => {
    await withTenants(async (a) => {
      const member = parseUserId(a.adminUserId);
      const work = viewOrganization(a);
      await expect(
        platform.run({ kind: "operator", userId: member }, work),
      ).rejects.toThrow(NotAPlatformAdminError);
      expect(work).not.toHaveBeenCalled();
      expect(await entriesBy(member)).toEqual([]);
    });
  });

  it("refuses an operator on the first run after their row is removed", async () => {
    await withTenants(async (a) => {
      const operator = parseUserId(a.adminUserId);
      await makePlatformAdmin(db, operator);
      await platform.run(
        { kind: "operator", userId: operator },
        viewOrganization(a),
      );
      // As the owner, like the product owner in the SQL editor.
      await db.execute(
        sql`delete from app.platform_admins where user_id = ${operator}`,
      );
      await expect(
        platform.run(
          { kind: "operator", userId: operator },
          viewOrganization(a),
        ),
      ).rejects.toThrow(NotAPlatformAdminError);
      expect(await entriesBy(operator)).toHaveLength(1);
    });
  });

  it("doesn't check a system job", async () => {
    await withTenants(async (a) => {
      await expect(
        platform.run(
          { kind: "system", job: "retention-sweep" },
          viewOrganization(a),
        ),
      ).resolves.toBe("done");
    });
  });
});
