import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { parseUserId, type UserId } from "@/core/auth/identity";

import { createDb } from "./client";
import { makePlatformAdmin, testDatabaseUrl } from "./testing";
import { withTransaction, type Tx } from "./transaction";
import { drizzleUserUnitOfWork } from "./unit-of-work";
import { withUserTransaction } from "./user-transaction";

// One connection, so every transaction reuses the same pooled session.
const { db, pool } = createDb(testDatabaseUrl(), 1);
afterAll(() => pool.end());

async function session(tx: Tx) {
  const { rows } = await tx.execute<{
    role: string;
    user: string | null;
    org: string | null;
  }>(
    sql`select current_user as role, app.current_user_id() as user,
               app.current_org_id() as org`,
  );
  return rows[0]!;
}

describe("withUserTransaction", () => {
  it("runs as app_user with the user set and no tenant", async () => {
    const userId = parseUserId(randomUUID());
    expect(await withUserTransaction(db, userId, session)).toEqual({
      role: "app_user",
      user: userId,
      org: null,
    });
  });

  it("leaves no role or user on the connection afterwards", async () => {
    await withUserTransaction(db, parseUserId(randomUUID()), session);
    expect(await withTransaction(db, session)).toEqual({
      role: "postgres",
      user: null,
      org: null,
    });
  });

  it("rejects an ID that isn't a UUID without connecting", async () => {
    const unreachable = createDb("postgresql://x:y@127.0.0.1:1/none", 1);
    await expect(
      withUserTransaction(unreachable.db, "user-1" as UserId, session),
    ).rejects.toThrow("UserId must be a UUID");
    await unreachable.pool.end();
  });
});

describe("drizzleUserUnitOfWork", () => {
  it("creates the user's profile and commits it", async () => {
    const userId = parseUserId(randomUUID());
    await db.execute(sql`
      insert into auth.users (id, aud, role, email, created_at, updated_at)
      values (${userId}, 'authenticated', 'authenticated',
              ${`uow-${userId.slice(0, 8)}@test.local`}, now(), now())
    `);
    try {
      const unitOfWork = drizzleUserUnitOfWork(() => db);
      const created = await unitOfWork.run(userId, (ctx) =>
        ctx.profiles.ensure(),
      );
      expect(created.userId).toBe(userId);
      const again = await unitOfWork.run(userId, (ctx) => ctx.profiles.get());
      expect(again).toEqual(created);
    } finally {
      // Cascades to app.profiles.
      await db.execute(sql`delete from auth.users where id = ${userId}`);
    }
  });
});

describe("isPlatformAdmin in the user unit of work", () => {
  it("is true only for a platform admin", async () => {
    const operator = parseUserId(randomUUID());
    const member = parseUserId(randomUUID());
    for (const id of [operator, member]) {
      await db.execute(sql`
        insert into auth.users (id, aud, role, email, created_at, updated_at)
        values (${id}, 'authenticated', 'authenticated',
                ${`uow-${id.slice(0, 8)}@test.local`}, now(), now())
      `);
    }
    try {
      await makePlatformAdmin(db, operator);
      const unitOfWork = drizzleUserUnitOfWork(() => db);
      expect(
        await unitOfWork.run(operator, (ctx) => ctx.isPlatformAdmin()),
      ).toBe(true);
      expect(await unitOfWork.run(member, (ctx) => ctx.isPlatformAdmin())).toBe(
        false,
      );
    } finally {
      // Cascades to app.platform_admins.
      await db.execute(
        sql`delete from auth.users where id in (${operator}, ${member})`,
      );
    }
  });
});
