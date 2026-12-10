/** The longest address the invitations table accepts (RFC 5321's path limit is lower; this is a sanity cap). */
export const MAX_EMAIL_LENGTH = 320;

// One "@", something on each side, a dot in the domain, no whitespace. The
// real check is that the invitee receives the email.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Trims and lower-cases an address, so one person has one form of it. */
export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

/** Whether a normalized address is plausible enough to send an invitation to. */
export function isEmail(value: string): boolean {
  return value.length <= MAX_EMAIL_LENGTH && EMAIL.test(value);
}
