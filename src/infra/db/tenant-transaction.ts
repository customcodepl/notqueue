import { sql } from "drizzle-orm";

import { parseUserId, type UserId } from "@/core/auth/identity";
import { parseOrgId, type OrgId } from "@/core/tenancy/ids";

import type { Db } from "./client";
import { withTransaction, type Tx } from "./transaction";

/**
 * Runs `fn` in a transaction as `app_tenant`, with the tenant set
 * transaction-locally (ADR-0005, ADR-0022). RLS then limits every row to
 * `orgId`; nothing survives the transaction on the pooled connection.
 * `userId` sets the user context too (ADR-0030), for work done on behalf of a
 * signed-in member; without it the user context is cleared.
 */
export async function withTenantTransaction<T>(
  db: Db,
  orgId: OrgId,
  fn: (tx: Tx) => Promise<T>,
  options: { userId?: UserId } = {},
): Promise<T> {
  // Checked again at runtime: a bad ID must fail before any query.
  const tenant = parseOrgId(orgId);
  const user = options.userId === undefined ? "" : parseUserId(options.userId);
  return withTransaction(db, async (tx) => {
    await tx.execute(sql`set local role app_tenant`);
    await tx.execute(sql`select set_config('app.org_id', ${tenant}, true)`);
    await tx.execute(sql`select set_config('app.user_id', ${user}, true)`);
    return fn(tx);
  });
}
