import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";

import type { AuthSession } from "@/application/ports/auth-provider";

// The browser session (ADR-0029): access and refresh tokens in host-only,
// HttpOnly, SameSite=Lax cookies. On HTTPS they carry the `__Host-` prefix,
// which the browser accepts only with Secure, Path=/ and no Domain.

const ACCESS = "nq_at";
const REFRESH = "nq_rt";

/** How long a browser stays signed in without activity (F-AUTH-LOGIN decision 3). */
export const REFRESH_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

/** HTTPS everywhere except the local dev and E2E servers on http://127.0.0.1. */
export function isSecureRequest(c: Context): boolean {
  return new URL(c.req.url).protocol === "https:";
}

export function sessionCookieNames(secure: boolean) {
  const prefix = secure ? "__Host-" : "";
  return { access: `${prefix}${ACCESS}`, refresh: `${prefix}${REFRESH}` };
}

function options(secure: boolean, maxAge: number) {
  return {
    path: "/",
    httpOnly: true,
    secure,
    sameSite: "Lax" as const,
    maxAge,
  };
}

export function readSessionCookies(c: Context): {
  accessToken: string | undefined;
  refreshToken: string | undefined;
} {
  const names = sessionCookieNames(isSecureRequest(c));
  return {
    accessToken: getCookie(c, names.access) || undefined,
    refreshToken: getCookie(c, names.refresh) || undefined,
  };
}

/** Sets both cookies; the access cookie lives as long as its token. */
export function setSessionCookies(
  c: Context,
  session: AuthSession,
  now: Date,
): void {
  const secure = isSecureRequest(c);
  const names = sessionCookieNames(secure);
  const accessMaxAge = Math.max(
    0,
    Math.floor((session.expiresAt.getTime() - now.getTime()) / 1000),
  );
  setCookie(
    c,
    names.access,
    session.accessToken,
    options(secure, accessMaxAge),
  );
  setCookie(
    c,
    names.refresh,
    session.refreshToken,
    options(secure, REFRESH_COOKIE_MAX_AGE_SECONDS),
  );
}

export function clearSessionCookies(c: Context): void {
  const secure = isSecureRequest(c);
  const names = sessionCookieNames(secure);
  for (const name of [names.access, names.refresh]) {
    deleteCookie(c, name, {
      path: "/",
      secure,
      httpOnly: true,
      sameSite: "Lax",
    });
  }
}

/** Whether the request carries any session cookie. */
export function hasSessionCookie(c: Context): boolean {
  const { accessToken, refreshToken } = readSessionCookies(c);
  return accessToken !== undefined || refreshToken !== undefined;
}
