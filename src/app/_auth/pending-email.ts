// The address a link was sent to, kept in this tab only so the check-email
// screen can show it masked and resend. Never in the URL (no PII in URLs).

export type LinkKind = "link" | "reset";

const KEY = "nq_pending_email";

type Pending = { email: string; kind: LinkKind };

export function savePendingEmail(pending: Pending): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(pending));
  } catch {
    // Storage blocked: the screen falls back to a message without the address.
  }
}

export function readPendingEmail(): Pending | null {
  try {
    const value: unknown = JSON.parse(
      window.sessionStorage.getItem(KEY) ?? "null",
    );
    if (
      typeof value === "object" &&
      value !== null &&
      typeof (value as Pending).email === "string" &&
      isLinkKind((value as Pending).kind)
    ) {
      return value as Pending;
    }
  } catch {
    // Storage blocked or garbage: treat as nothing stored.
  }
  return null;
}

export function isLinkKind(value: unknown): value is LinkKind {
  return value === "link" || value === "reset";
}

/** `m•••@example.com`: enough to recognize the address, not to read it out. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "•••";
  const first = [...email.slice(0, at)][0];
  return `${first}•••${email.slice(at)}`;
}
