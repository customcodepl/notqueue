// A failed Playwright request lists its headers in the error message
// (`- cookie: _vercel_jwt=…; sb-…-auth-token=…`). On a deployment those are
// the bypass cookie and the staging test user's session, and the job log of
// this public repository is readable by anyone (F-FOUND-PREVIEW-E2E,
// deviation 7).

const SECRET_HEADERS =
  /(^|[\s"'{,])((?:set-)?cookie|authorization|x-vercel-protection-bypass)(["']?\s*[:=]\s*)[^\n\x1b]*/gim;
const SECRET_COOKIES =
  /\b(_vercel_jwt|sb-[\w-]*auth-token[\w.-]*)=[^;\s"'\x1b]*/g;

export const REDACTED = "[redacted]";

/** The text with every secret header's value and every session cookie removed. */
export function redact(text: string): string {
  return text
    .replace(SECRET_HEADERS, `$1$2$3${REDACTED}`)
    .replace(SECRET_COOKIES, `$1=${REDACTED}`);
}
