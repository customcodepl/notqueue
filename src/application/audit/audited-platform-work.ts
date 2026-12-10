import type { PlatformAuditLog } from "@/application/ports/audit-log";

/** A platform transaction recorded nothing in the audit log (ADR-0035). */
export class UnauditedPlatformWorkError extends Error {
  constructor() {
    super("Platform work must record at least one audit entry");
    this.name = "UnauditedPlatformWorkError";
  }
}

/**
 * Runs platform work with `log`, and throws `UnauditedPlatformWorkError`
 * when the work recorded nothing (ADR-0035). The platform unit of work calls
 * it inside the transaction, so the throw rolls the work back.
 */
export async function auditedPlatformWork<T>(
  log: PlatformAuditLog,
  fn: (audit: PlatformAuditLog) => Promise<T>,
): Promise<T> {
  let recorded = 0;
  const result = await fn({
    async record(record) {
      await log.record(record);
      recorded += 1;
    },
  });
  if (recorded === 0) throw new UnauditedPlatformWorkError();
  return result;
}
