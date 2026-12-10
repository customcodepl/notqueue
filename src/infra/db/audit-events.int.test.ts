import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import {
  asPlatform,
  asTenant,
  createTestDb,
  inRollback,
  INSUFFICIENT_PRIVILEGE,
  pgErrorCode,
  seedTwoTenants,
} from "./testing";
import type { Tx } from "./transaction";

// The append-only audit log at the database level (ADR-0034, ADR-0035). The
// generated isolation tests cover reads and forged rows across tenants.

const { db, close } = createTestDb();
afterAll(close);

const CHECK_VIOLATION = "23514";

interface Entry {
  org_id: string | null;
  actor_kind: "member" | "operator" | "system";
  actor_user_id?: string | null;
  actor_job?: string | null;
  action?: string;
}

function insert(sp: Tx, entry: Entry) {
  return sp.execute(sql`
    insert into app.audit_events
      (org_id, actor_kind, actor_user_id, actor_job, action, target_type)
    values (${entry.org_id}, ${entry.actor_kind}, ${entry.actor_user_id ?? null},
            ${entry.actor_job ?? null}, ${entry.action ?? "staff.invitation.created"},
            'invitation')`);
}

/** The Postgres error code of `query`, run in a savepoint; null when it succeeds. */
async function errorCode(
  tx: Tx,
  query: (sp: Tx) => Promise<unknown>,
): Promise<string | null> {
  try {
    await tx.transaction(async (sp) => {
      await query(sp);
    });
    return null;
  } catch (error) {
    return pgErrorCode(error) ?? "unknown";
  }
}

/** As `app_tenant` for `orgId`, on behalf of `userId` (like `runAs`). */
function asMember<T>(
  tx: Tx,
  orgId: string,
  userId: string,
  fn: (sp: Tx) => Promise<T>,
): Promise<T> {
  return asTenant(tx, orgId, async (sp) => {
    await sp.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    return fn(sp);
  });
}

async function count(tx: Tx, orgId: string | null): Promise<number> {
  const { rows } = await tx.execute<{ n: number }>(
    sql`select count(*)::int as n from app.audit_events
        where org_id is not distinct from ${orgId}`,
  );
  return rows[0]!.n;
}

describe("app.audit_events as app_tenant", () => {
  it("accepts a member entry for its own organization and user, at the database time", async () => {
    await inRollback(db, async (tx) => {
      const { a } = await seedTwoTenants(tx);
      const written = await asMember(tx, a.orgId, a.adminUserId, async (sp) => {
        await insert(sp, {
          org_id: a.orgId,
          actor_kind: "member",
          actor_user_id: a.adminUserId,
          action: "staff.invitation.revoked",
        });
        // The tenant can't read the log, so look as the owner. now() is
        // the transaction start; compared in SQL, as a JS Date drops the
        // microseconds.
        await sp.execute(sql`reset role`);
        const { rows } = await sp.execute<{ fromDb: boolean }>(
          sql`select occurred_at = now() as "fromDb" from app.audit_events
                where org_id = ${a.orgId} and action = 'staff.invitation.revoked'`,
        );
        return rows;
      });
      expect(written).toEqual([{ fromDb: true }]);
    });
  });

  it("reads no entry, not even its own", async () => {
    await inRollback(db, async (tx) => {
      const { a } = await seedTwoTenants(tx);
      const code = await asMember(tx, a.orgId, a.adminUserId, (sp) =>
        errorCode(sp, (inner) => count(inner, a.orgId)),
      );
      expect(code).toBe(INSUFFICIENT_PRIVILEGE);
    });
  });

  it.each<
    [string, (ids: { org: string; user: string; other: string }) => Entry]
  >([
    [
      "an operator entry",
      ({ org, user }) => ({
        org_id: org,
        actor_kind: "operator",
        actor_user_id: user,
      }),
    ],
    [
      "a system entry",
      ({ org }) => ({
        org_id: org,
        actor_kind: "system",
        actor_job: "retention-sweep",
      }),
    ],
    [
      "an entry without an organization",
      ({ user }) => ({
        org_id: null,
        actor_kind: "member",
        actor_user_id: user,
      }),
    ],
    [
      "an entry naming another user",
      ({ org, other }) => ({
        org_id: org,
        actor_kind: "member",
        actor_user_id: other,
      }),
    ],
  ])("rejects %s", async (_, build) => {
    await inRollback(db, async (tx) => {
      const { a } = await seedTwoTenants(tx);
      const entry = build({
        org: a.orgId,
        user: a.adminUserId,
        other: a.staffUserId,
      });
      const code = await asMember(tx, a.orgId, a.adminUserId, (sp) =>
        errorCode(sp, (inner) => insert(inner, entry)),
      );
      // A member entry with org_id null fails the check constraint first.
      expect([INSUFFICIENT_PRIVILEGE, CHECK_VIOLATION]).toContain(code);
    });
  });

  it("rejects a member entry without a user context", async () => {
    await inRollback(db, async (tx) => {
      const { a } = await seedTwoTenants(tx);
      const code = await asTenant(tx, a.orgId, (sp) =>
        errorCode(sp, (inner) =>
          insert(inner, {
            org_id: a.orgId,
            actor_kind: "member",
            actor_user_id: a.adminUserId,
          }),
        ),
      );
      expect(code).toBe(INSUFFICIENT_PRIVILEGE);
    });
  });
});

describe("app.audit_events as app_platform", () => {
  it("accepts operator and system entries for any organization or none, and reads them all", async () => {
    await inRollback(db, async (tx) => {
      const { a, b } = await seedTwoTenants(tx);
      const operator = a.adminUserId;
      const seen = await asPlatform(tx, async (sp) => {
        await insert(sp, {
          org_id: b.orgId,
          actor_kind: "operator",
          actor_user_id: operator,
        });
        await insert(sp, {
          org_id: null,
          actor_kind: "operator",
          actor_user_id: operator,
        });
        await insert(sp, {
          org_id: a.orgId,
          actor_kind: "system",
          actor_job: "retention-sweep",
        });
        return {
          a: await count(sp, a.orgId),
          b: await count(sp, b.orgId),
          none: await count(sp, null),
        };
      });
      // One seeded entry per tenant plus the ones above.
      expect(seen.a).toBe(2);
      expect(seen.b).toBe(2);
      expect(seen.none).toBeGreaterThanOrEqual(1);
    });
  });

  it("rejects a member entry", async () => {
    await inRollback(db, async (tx) => {
      const { a } = await seedTwoTenants(tx);
      const code = await asPlatform(tx, (sp) =>
        errorCode(sp, (inner) =>
          insert(inner, {
            org_id: a.orgId,
            actor_kind: "member",
            actor_user_id: a.adminUserId,
          }),
        ),
      );
      expect(code).toBe(INSUFFICIENT_PRIVILEGE);
    });
  });
});

describe("app.audit_events is append-only", () => {
  const statements = {
    update: sql`update app.audit_events set action = action`,
    delete: sql`delete from app.audit_events`,
    truncate: sql`truncate app.audit_events`,
  };

  describe.each(Object.entries(statements))("%s", (_, statement) => {
    it("fails as app_tenant", async () => {
      await inRollback(db, async (tx) => {
        const { a } = await seedTwoTenants(tx);
        const code = await asMember(tx, a.orgId, a.adminUserId, (sp) =>
          errorCode(sp, (inner) => inner.execute(statement)),
        );
        expect(code).toBe(INSUFFICIENT_PRIVILEGE);
      });
    });

    it("fails as app_platform", async () => {
      await inRollback(db, async (tx) => {
        await seedTwoTenants(tx);
        const code = await asPlatform(tx, (sp) =>
          errorCode(sp, (inner) => inner.execute(statement)),
        );
        expect(code).toBe(INSUFFICIENT_PRIVILEGE);
      });
    });

    it("fails as the owner, with the trigger's message", async () => {
      await inRollback(db, async (tx) => {
        await seedTwoTenants(tx);
        let message = "";
        try {
          await tx.transaction((sp) => sp.execute(statement));
        } catch (error) {
          const cause = (error as { cause?: { message?: string } }).cause;
          message = cause?.message ?? String(error);
        }
        expect(message).toContain("app.audit_events is append-only");
      });
    });
  });
});

describe("app.audit_events constraints", () => {
  const user = randomUUID();
  it.each<[string, Entry]>([
    ["a member without a user", { org_id: null, actor_kind: "member" }],
    [
      "an operator with a job",
      {
        org_id: null,
        actor_kind: "operator",
        actor_user_id: user,
        actor_job: "sweep",
      },
    ],
    ["a system actor without a job", { org_id: null, actor_kind: "system" }],
    [
      "a system actor with a user",
      {
        org_id: null,
        actor_kind: "system",
        actor_user_id: user,
        actor_job: "sweep",
      },
    ],
    [
      "a member without an organization",
      { org_id: null, actor_kind: "member", actor_user_id: user },
    ],
    [
      "a malformed action",
      {
        org_id: null,
        actor_kind: "operator",
        actor_user_id: user,
        action: "Invited",
      },
    ],
  ])("reject %s", async (_, entry) => {
    await inRollback(db, async (tx) => {
      expect(await errorCode(tx, (sp) => insert(sp, entry))).toBe(
        CHECK_VIOLATION,
      );
    });
  });
});
