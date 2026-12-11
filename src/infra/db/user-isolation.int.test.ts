import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { parseUserId } from "@/core/auth/identity";

import { createDb } from "./client";
import { LOCAL_API_ROLE_PASSWORD } from "./env";
import { drizzleProfileRepository } from "./profiles";
import {
  asTenant,
  asUser,
  createTestDb,
  INSUFFICIENT_PRIVILEGE,
  insertAuthUser,
  inRollback,
  pgErrorCode,
  seedTwoTenants,
  seedTwoUsers,
  testDatabaseUrl,
  USER_TABLES,
  type UserTable,
} from "./testing";
import type { Tx } from "./transaction";

// Isolation of user-scoped tables (ADR-0030): a user sees and changes only
// their own rows; no context, other roles and the runtime role see nothing.

const { db, close } = createTestDb();
afterAll(close);

const DENIED = "denied" as const;

async function attempt<T>(query: () => Promise<T>): Promise<T | typeof DENIED> {
  try {
    return await query();
  } catch (error) {
    if (pgErrorCode(error) === INSUFFICIENT_PRIVILEGE) return DENIED;
    throw error;
  }
}

const target = (table: UserTable) => sql`app.${sql.identifier(table.table)}`;

function ownerIds(sp: Tx, table: UserTable) {
  return attempt(async () => {
    const { rows } = await sp.execute<{ owner: string }>(
      sql`select ${sql.identifier(table.ownerColumn)}::text as owner from ${target(table)}`,
    );
    return rows.map((row) => row.owner);
  });
}

async function seedUsers(tx: Tx, table: UserTable) {
  const users = await seedTwoUsers(tx);
  await table.seedRow?.(tx, users.a);
  await table.seedRow?.(tx, users.b);
  return users;
}

describe.each(USER_TABLES)("isolation of app.$table", (table) => {
  it("shows a user only their own rows", async () => {
    await inRollback(db, async (tx) => {
      const { a } = await seedUsers(tx, table);
      const seen = await asUser(tx, a.userId, (sp) => ownerIds(sp, table));
      expect(seen).toEqual([a.userId]);
    });
  });

  it("shows nothing without a user context", async () => {
    await inRollback(db, async (tx) => {
      await seedUsers(tx, table);
      const seen = await asUser(tx, null, (sp) => ownerIds(sp, table));
      expect(seen === DENIED || seen.length === 0).toBe(true);
    });
  });

  it("rejects a row owned by another user", async () => {
    await inRollback(db, async (tx) => {
      const { a } = await seedUsers(tx, table);
      const other = { userId: await insertAuthUser(tx, "c") };
      const values = table.newRow(other);
      const columns = Object.keys(values).map((name) => sql.identifier(name));
      const result = await asUser(tx, a.userId, (sp) =>
        attempt(() =>
          sp.execute(
            sql`insert into ${target(table)} (${sql.join(columns, sql`, `)})
                values (${sql.join(
                  Object.values(values).map((value) => sql`${value}`),
                  sql`, `,
                )})`,
          ),
        ),
      );
      expect(result).toBe(DENIED);
    });
  });

  it("changes none of another user's rows", async () => {
    await inRollback(db, async (tx) => {
      const { a, b } = await seedUsers(tx, table);
      const column = sql.identifier(table.touchColumn);
      const result = await asUser(tx, a.userId, (sp) =>
        attempt(() =>
          sp.execute(
            sql`update ${target(table)} set ${column} = ${column}
                where ${sql.identifier(table.ownerColumn)} = ${b.userId}`,
          ),
        ),
      );
      if (result !== DENIED) expect(result.rowCount).toBe(0);
    });
  });

  it("is invisible to the tenant role", async () => {
    await inRollback(db, async (tx) => {
      const { a } = await seedTwoTenants(tx);
      await seedUsers(tx, table);
      const seen = await asTenant(tx, a.orgId, (sp) => ownerIds(sp, table));
      expect(seen === DENIED || seen.length === 0).toBe(true);
    });
  });

  it.each(["anon", "authenticated", "app_tenant"])(
    "gives %s no direct privileges",
    async (role) => {
      const { rows } = await db.execute<{ allowed: boolean }>(
        sql`select has_table_privilege(${role}, ${`app.${table.table}`},
              'select, insert, update, delete') as allowed`,
      );
      expect(rows).toEqual([{ allowed: false }]);
    },
  );

  it.each(["select", "insert", "update", "delete"] as const)(
    "gives app_platform %s only where the registry says so",
    async (privilege) => {
      const { rows } = await db.execute<{ allowed: boolean }>(
        sql`select has_table_privilege('app_platform', ${`app.${table.table}`},
              ${privilege}) as allowed`,
      );
      expect(rows).toEqual([
        { allowed: (table.platformPrivileges ?? []).includes(privilege) },
      ]);
    },
  );
});

describe("the runtime role notqueue_api", () => {
  const url = new URL(testDatabaseUrl());
  url.username = "notqueue_api";
  url.password = LOCAL_API_ROLE_PASSWORD;
  const api = createDb(url.toString(), 1);
  afterAll(() => api.pool.end());

  it.each(USER_TABLES)(
    "can't read app.$table without switching role",
    async (table) => {
      const result = await attempt(() =>
        api.db.execute(sql`select 1 from ${target(table)} limit 1`),
      );
      expect(result).toBe(DENIED);
    },
  );
});

describe("app.profiles", () => {
  it("is created once by ensure() and read back by get()", async () => {
    await inRollback(db, async (tx) => {
      const userId = parseUserId(await insertAuthUser(tx));
      await asUser(tx, userId, async (sp) => {
        const repo = drizzleProfileRepository(sp, userId);
        expect(await repo.get()).toBeNull();
        const created = await repo.ensure();
        expect(created).toEqual({ userId, displayName: null, locale: null });
        expect(await repo.ensure()).toEqual(created);
        expect(await repo.get()).toEqual(created);
      });
    });
  });

  it("reads an unsupported locale as not chosen", async () => {
    await inRollback(db, async (tx) => {
      const userId = parseUserId(await insertAuthUser(tx));
      await tx.execute(
        sql`insert into app.profiles (user_id, locale) values (${userId}, 'de')`,
      );
      const profile = await asUser(tx, userId, (sp) =>
        drizzleProfileRepository(sp, userId).get(),
      );
      expect(profile?.locale).toBeNull();
    });
  });

  it("rejects a blank or too long display name", async () => {
    for (const name of ["", "x".repeat(81)]) {
      await inRollback(db, async (tx) => {
        const userId = await insertAuthUser(tx);
        await expect(
          tx.execute(
            sql`insert into app.profiles (user_id, display_name) values (${userId}, ${name})`,
          ),
        ).rejects.toThrow();
      });
    }
  });

  it("sets updated_at on update and goes away with the auth user", async () => {
    await inRollback(db, async (tx) => {
      const userId = await insertAuthUser(tx);
      await tx.execute(
        sql`insert into app.profiles (user_id, updated_at) values (${userId}, now() - interval '1 day')`,
      );
      const { rows } = await tx.execute<{ fresh: boolean }>(
        sql`update app.profiles set display_name = 'Ola' where user_id = ${userId}
            returning updated_at > now() - interval '1 minute' as fresh`,
      );
      expect(rows).toEqual([{ fresh: true }]);
      await tx.execute(sql`delete from auth.users where id = ${userId}`);
      const left = await tx.execute(
        sql`select 1 from app.profiles where user_id = ${userId}`,
      );
      expect(left.rows).toHaveLength(0);
    });
  });
});
