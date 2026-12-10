import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import {
  asPlatform,
  asUser,
  createTestDb,
  INSUFFICIENT_PRIVILEGE,
  insertAuthUser,
  insertOrganization,
  inRollback,
  pgErrorCode,
} from "./testing";
import type { Tx } from "./transaction";

// Platform admins (ADR-0039) and retention days (F-PLATFORM-CONSOLE
// decision 3), migration 0006. The generic user-table checks run in
// user-isolation.int.test.ts.

const { db, close } = createTestDb();
afterAll(close);

async function errorCode(query: () => Promise<unknown>) {
  try {
    await query();
    return undefined;
  } catch (error) {
    return pgErrorCode(error);
  }
}

const CHECK_VIOLATION = "23514";

async function addOperator(tx: Tx, label: string): Promise<string> {
  const userId = await insertAuthUser(tx, label);
  await tx.execute(
    sql`insert into app.platform_admins (user_id) values (${userId})`,
  );
  return userId;
}

async function operatorIds(sp: Tx): Promise<string[]> {
  const { rows } = await sp.execute<{ id: string }>(
    sql`select user_id::text as id from app.platform_admins`,
  );
  return rows.map((row) => row.id);
}

describe("app.platform_admins", () => {
  it("lets a user read only whether they are an operator", async () => {
    await inRollback(db, async (tx) => {
      const operator = await addOperator(tx, "operator");
      await addOperator(tx, "other-operator");
      const member = await insertAuthUser(tx, "member");
      expect(await asUser(tx, operator, operatorIds)).toEqual([operator]);
      expect(await asUser(tx, member, operatorIds)).toEqual([]);
    });
  });

  it("lets the platform role read every operator", async () => {
    await inRollback(db, async (tx) => {
      const first = await addOperator(tx, "operator-1");
      const second = await addOperator(tx, "operator-2");
      const seen = await asPlatform(tx, operatorIds);
      expect(seen).toEqual(expect.arrayContaining([first, second]));
    });
  });

  it("can't be written by a user, even for their own row", async () => {
    await inRollback(db, async (tx) => {
      const userId = await insertAuthUser(tx, "self");
      const code = await asUser(tx, userId, (sp) =>
        errorCode(() =>
          sp.execute(
            sql`insert into app.platform_admins (user_id) values (${userId})`,
          ),
        ),
      );
      expect(code).toBe(INSUFFICIENT_PRIVILEGE);
    });
  });

  it("can't be written or emptied by the platform role", async () => {
    await inRollback(db, async (tx) => {
      const operator = await addOperator(tx, "operator");
      const newcomer = await insertAuthUser(tx, "newcomer");
      for (const statement of [
        sql`insert into app.platform_admins (user_id) values (${newcomer})`,
        sql`update app.platform_admins set created_at = now() where user_id = ${operator}`,
        sql`delete from app.platform_admins where user_id = ${operator}`,
      ]) {
        const code = await asPlatform(tx, (sp) =>
          errorCode(() => sp.execute(statement)),
        );
        expect(code).toBe(INSUFFICIENT_PRIVILEGE);
      }
    });
  });

  it("goes away with the auth user", async () => {
    await inRollback(db, async (tx) => {
      const operator = await addOperator(tx, "operator");
      await tx.execute(sql`delete from auth.users where id = ${operator}`);
      const { rows } = await tx.execute(
        sql`select 1 from app.platform_admins where user_id = ${operator}`,
      );
      expect(rows).toEqual([]);
    });
  });
});

describe("app.organizations.retention_days", () => {
  it("defaults to 30 days", async () => {
    await inRollback(db, async (tx) => {
      const orgId = await insertOrganization(tx);
      const { rows } = await tx.execute<{ days: number }>(
        sql`select retention_days as days from app.organizations where id = ${orgId}`,
      );
      expect(rows).toEqual([{ days: 30 }]);
    });
  });

  it.each([1, 365])("accepts %i days", async (days) => {
    await inRollback(db, async (tx) => {
      const orgId = await insertOrganization(tx);
      await tx.execute(
        sql`update app.organizations set retention_days = ${days} where id = ${orgId}`,
      );
    });
  });

  it.each([0, 366, -1])("rejects %i days", async (days) => {
    await inRollback(db, async (tx) => {
      const orgId = await insertOrganization(tx);
      const code = await errorCode(() =>
        tx.execute(
          sql`update app.organizations set retention_days = ${days} where id = ${orgId}`,
        ),
      );
      expect(code).toBe(CHECK_VIOLATION);
    });
  });
});
