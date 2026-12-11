// After creating an organization, its page says where the invitation went.
// The address stays in this tab's sessionStorage, never in the URL (no PII
// in URLs), and is shown on that organization's page only, for a minute or
// until the operator's first change there.

const KEY = "nq_operator_created";
const SHOWN_FOR_MS = 60_000;

type Created = { orgId: string; email: string; at: number };

export function saveCreatedFlash(created: Omit<Created, "at">): void {
  try {
    window.sessionStorage.setItem(
      KEY,
      JSON.stringify({ ...created, at: Date.now() }),
    );
  } catch {
    // Storage blocked: the page opens without the message.
  }
}

/** The invited address if `orgId` was just created in this tab. */
export function readCreatedFlash(orgId: string): string | null {
  try {
    const value: unknown = JSON.parse(
      window.sessionStorage.getItem(KEY) ?? "null",
    );
    if (
      typeof value === "object" &&
      value !== null &&
      (value as Created).orgId === orgId &&
      typeof (value as Created).email === "string" &&
      typeof (value as Created).at === "number" &&
      Date.now() - (value as Created).at < SHOWN_FOR_MS
    ) {
      return (value as Created).email;
    }
  } catch {
    // Storage blocked or garbage: nothing to show.
  }
  return null;
}

export function clearCreatedFlash(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
