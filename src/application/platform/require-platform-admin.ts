import type { UserId } from "@/core/auth/identity";
import type { PlatformAuditActor } from "@/core/audit/audit-entry";

import { NotAPlatformAdminError } from "./errors";

/**
 * Throws `NotAPlatformAdminError` when `actor` is an operator who isn't a
 * platform admin (ADR-0039). System jobs pass. The platform unit of work
 * calls it inside its transaction, before the work runs, so removing an
 * operator takes effect on their next request.
 */
export async function requirePlatformAdmin(
  actor: PlatformAuditActor,
  isPlatformAdmin: (userId: UserId) => Promise<boolean>,
): Promise<void> {
  if (actor.kind !== "operator") return;
  if (!(await isPlatformAdmin(actor.userId))) {
    throw new NotAPlatformAdminError();
  }
}
