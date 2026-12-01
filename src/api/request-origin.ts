import type { Context } from "hono";

/**
 * The origin the browser sent this request to. `next dev` and `next start`
 * build `request.url` from the configured hostname (`localhost`), not from
 * the `Host` header, so a page opened on 127.0.0.1 would look cross-origin.
 * A browser always sets `Host` to the address it requested, which is what
 * the Origin check and the email link callback need.
 */
export function requestOrigin(c: Context): string {
  const url = new URL(c.req.url);
  const host = c.req.header("Host") ?? url.host;
  return `${url.protocol}//${host}`;
}
