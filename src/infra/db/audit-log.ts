import type { AuditLog, PlatformAuditLog } from "@/application/ports/audit-log";
import type { UserId } from "@/core/auth/identity";
import {
  assertAuditActor,
  assertAuditRecord,
  type AuditActor,
  type AuditRecord,
  type PlatformAuditActor,
} from "@/core/audit/audit-entry";
import type { OrgId } from "@/core/tenancy/ids";

import { auditEvents } from "./schema";
import type { Tx } from "./transaction";

// The audit log bound to the caller's transaction and actor (ADR-0034). It
// never opens a transaction of its own and never reads back: the tenant role
// may only insert. `id` and `occurred_at` are set by the database.

async function insert(
  tx: Tx,
  actor: AuditActor,
  orgId: OrgId | null,
  record: AuditRecord,
): Promise<void> {
  assertAuditRecord(record);
  await tx.insert(auditEvents).values({
    orgId,
    actorKind: actor.kind,
    actorUserId: actor.kind === "system" ? null : actor.userId,
    actorJob: actor.kind === "system" ? actor.job : null,
    action: record.action,
    targetType: record.target.type,
    targetId: record.target.id ?? null,
    payload: record.payload ?? {},
  });
}

/** For `runAs`: entries by the member `userId` in the transaction's organization. */
export function drizzleMemberAuditLog(
  tx: Tx,
  orgId: OrgId,
  userId: UserId,
): AuditLog {
  const actor: AuditActor = { kind: "member", userId };
  return { record: (record) => insert(tx, actor, orgId, record) };
}

/** For platform transactions: entries by an operator or a system job. */
export function drizzlePlatformAuditLog(
  tx: Tx,
  actor: PlatformAuditActor,
): PlatformAuditLog {
  assertAuditActor(actor);
  return { record: (record) => insert(tx, actor, record.orgId, record) };
}
