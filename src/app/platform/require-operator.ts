import { notFound } from "next/navigation";

import type { AuthIdentity } from "@/core/auth/identity";
import { requireSignedIn } from "@/server/session";
import { operatorCheck } from "@/server/use-cases";

/**
 * For every operator page (ADR-0039): signs in first, then answers 404 to
 * anyone who isn't a platform admin, as `/api/v1/platform` does. The use
 * cases the pages call check again in their own transaction.
 */
export async function requireOperator(path: string): Promise<AuthIdentity> {
  const { identity } = await requireSignedIn(path);
  if (!(await operatorCheck(identity.userId))) notFound();
  return identity;
}
