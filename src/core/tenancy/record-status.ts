import type { RecordStatus } from "./venue";

// Organizations and venues are suspended and reactivated, never deleted
// (ADR-0040).

export const RECORD_STATUSES = [
  "active",
  "suspended",
] as const satisfies readonly RecordStatus[];

export function isRecordStatus(value: unknown): value is RecordStatus {
  return (RECORD_STATUSES as readonly unknown[]).includes(value);
}

/** What setting a status does: a change, or nothing when it already has it. */
export type StatusChange = "suspended" | "reactivated";

/** The change from `from` to `to`, or null when the status stays. */
export function statusChange(
  from: RecordStatus,
  to: RecordStatus,
): StatusChange | null {
  if (from === to) return null;
  return to === "suspended" ? "suspended" : "reactivated";
}
