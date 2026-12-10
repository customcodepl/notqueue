import type {
  AuditRecord,
  PlatformAuditRecord,
} from "@/core/audit/audit-entry";

/**
 * Appends to the audit log inside the use case's transaction (ADR-0034). An
 * implementation is bound to one open transaction and to its actor: the
 * entry commits or rolls back with the action, and the use case can't name
 * another actor. The organization is the transaction's own.
 */
export interface AuditLog {
  record(record: AuditRecord): Promise<void>;
}

/** The audit log of a platform transaction: each entry names its organization, or none. */
export interface PlatformAuditLog {
  record(record: PlatformAuditRecord): Promise<void>;
}
