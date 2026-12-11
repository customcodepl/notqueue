import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";

import type { Db } from "../client";
import type { Tx } from "../transaction";

// The two-user isolation harness for user-scoped tables (ADR-0030), the
// counterpart of the two-tenant harness in tenants.ts.

/** Inserts a bare `auth.users` row as the owner and returns its ID. */
export async function insertAuthUser(tx: Tx, label = "user"): Promise<string> {
  const id = randomUUID();
  await tx.execute(sql`
    insert into auth.users (id, aud, role, email, created_at, updated_at)
    values (${id}, 'authenticated', 'authenticated',
            ${`${label}-${id.slice(0, 8)}@test.local`}, now(), now())
  `);
  return id;
}

/** Makes `userId` a platform admin (ADR-0039), as the owner. */
export async function makePlatformAdmin(
  executor: Db | Tx,
  userId: string,
): Promise<void> {
  await executor.execute(
    sql`insert into app.platform_admins (user_id) values (${userId})`,
  );
}

export interface SeededUser {
  readonly userId: string;
}

/** Two auth users, each with a profile. */
export async function seedTwoUsers(
  tx: Tx,
): Promise<{ a: SeededUser; b: SeededUser }> {
  const seed = async (label: string): Promise<SeededUser> => {
    const userId = await insertAuthUser(tx, label);
    await tx.execute(
      sql`insert into app.profiles (user_id, display_name) values (${userId}, ${`User ${label}`})`,
    );
    return { userId };
  };
  return { a: await seed("a"), b: await seed("b") };
}

/**
 * Every user-scoped table in schema `app`, for the generated isolation tests.
 * A new user-scoped table must be added here; the catalog test fails until
 * it is.
 */
export interface UserTable {
  readonly table: string;
  /** The column that holds the owner: `user_id`. */
  readonly ownerColumn: string;
  /** A no-op update target, to prove another user's rows can't be changed. */
  readonly touchColumn: string;
  /** Column values for a new row owned by `user`. */
  readonly newRow: (user: SeededUser) => Record<string, unknown>;
  /**
   * Inserts, as the owner, the row a seeded user has in this table, when
   * `seedTwoUsers` doesn't already create it.
   */
  readonly seedRow?: (tx: Tx, user: SeededUser) => Promise<void>;
  /** What `app_platform` may do on the table; nothing when omitted. */
  readonly platformPrivileges?: readonly (
    "select" | "insert" | "update" | "delete"
  )[];
}

export const USER_TABLES: readonly UserTable[] = [
  {
    table: "profiles",
    ownerColumn: "user_id",
    touchColumn: "display_name",
    // Each seeded user already has a profile, so a second insert for the
    // same user would also fail on the primary key; the isolation test
    // inserts for a fresh user instead (see user-isolation.int.test.ts).
    newRow: (user) => ({ user_id: user.userId }),
  },
  {
    // Written by no API role (ADR-0039), so every insert and update is denied.
    table: "platform_admins",
    ownerColumn: "user_id",
    touchColumn: "created_at",
    newRow: (user) => ({ user_id: user.userId }),
    seedRow: (tx, user) => makePlatformAdmin(tx, user.userId),
    // The operator check in the platform transaction.
    platformPrivileges: ["select"],
  },
];
