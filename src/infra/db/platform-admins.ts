import { eq, sql } from "drizzle-orm";

import type { UserId } from "@/core/auth/identity";

import { platformAdmins } from "./schema";
import type { Tx } from "./transaction";

/**
 * Whether `userId` is a platform admin (ADR-0039). As `app_platform` it sees
 * every operator; as `app_user`, RLS shows only the user's own row, so it
 * answers only for the signed-in user.
 */
export async function isPlatformAdmin(
  tx: Tx,
  userId: UserId,
): Promise<boolean> {
  const [row] = await tx
    .select({ found: sql<boolean>`true` })
    .from(platformAdmins)
    .where(eq(platformAdmins.userId, userId))
    .limit(1);
  return row !== undefined;
}
