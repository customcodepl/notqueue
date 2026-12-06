import { sql } from "drizzle-orm";

import { parseUserId, type UserId } from "@/core/auth/identity";

import type { Db } from "./client";
import { withTransaction, type Tx } from "./transaction";

/**
 * Runs `fn` in a transaction as `app_user`, with the user set
 * transaction-locally (ADR-0030). RLS then limits user-scoped tables to
 * `userId`'s rows; no tenant context is set.
 */
export async function withUserTransaction<T>(
  db: Db,
  userId: UserId,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  // Checked again at runtime: a bad ID must fail before any query.
  const user = parseUserId(userId);
  return withTransaction(db, async (tx) => {
    await tx.execute(sql`set local role app_user`);
    await tx.execute(sql`select set_config('app.user_id', ${user}, true)`);
    await tx.execute(sql`select set_config('app.org_id', '', true)`);
    return fn(tx);
  });
}
