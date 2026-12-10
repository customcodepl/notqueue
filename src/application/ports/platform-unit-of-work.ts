import type { PlatformAuditActor } from "@/core/audit/audit-entry";

import type { PlatformAuditLog } from "./audit-log";
import type { EventOutbox } from "./event-outbox";

/** What an operator use case gets inside one platform transaction. */
export interface PlatformTransactionContext {
  readonly outbox: EventOutbox;
  /** The audit log, recording entries by the transaction's actor (ADR-0035). */
  readonly audit: PlatformAuditLog;
}

/**
 * Runs operator work in one transaction across all tenants (ADR-0022). Only
 * `src/application/platform/` and `src/server/` may import this port
 * (dependency-cruiser), so cross-tenant access stays in the platform module.
 */
export interface PlatformUnitOfWork {
  /**
   * Work by `actor`, an operator or a system job. `fn` must record at least
   * one audit entry, reads of tenant data included; otherwise the work rolls
   * back with `UnauditedPlatformWorkError` (ADR-0035). An operator who
   * isn't a platform admin is refused with `NotAPlatformAdminError` before
   * `fn` runs (ADR-0039).
   */
  run<T>(
    actor: PlatformAuditActor,
    fn: (ctx: PlatformTransactionContext) => Promise<T>,
  ): Promise<T>;
}
