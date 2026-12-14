// A failed Playwright request lists its headers in the error message
// (`- cookie: _vercel_jwt=…; sb-…-auth-token=…`). On a deployment those are
// the bypass cookie and the staging test user's session, and the job log of
// this public repository is readable by anyone (F-FOUND-PREVIEW-E2E,
// deviation 7).

import { stripVTControlCharacters } from "node:util";

const SECRET_HEADERS =
  /(^|[\s"'{,])((?:set-)?cookie|authorization|x-vercel-protection-bypass)(["']?\s*[:=]\s*)[^\n]*/gim;
const SECRET_COOKIES = /\b(_vercel_jwt|sb-[\w-]*auth-token[\w.-]*)=[^;\s"']*/g;

export const REDACTED = "[redacted]";

/**
 * The text without colors, and with every secret header's value and every
 * session cookie removed. Colors go first: Playwright colors its messages,
 * and a diff's highlight can split a value.
 */
export function redact(text: string): string {
  return stripVTControlCharacters(text)
    .replace(SECRET_HEADERS, `$1$2$3${REDACTED}`)
    .replace(SECRET_COOKIES, `$1=${REDACTED}`);
}
