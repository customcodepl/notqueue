import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { sessionCookieNames } from "@/api/session-cookies";
import type { AccessTokenVerifier } from "@/application/ports/auth-provider";
import type { AuthIdentity } from "@/core/auth/identity";

import { accessTokenVerifier } from "./auth";

// The session as Server Components see it (ADR-0029): the same cookies and
// the same verifier as `/api/v1`. Pages never refresh or write cookies; an
// expired session goes through `GET /api/v1/auth/refresh` and comes back.

export type AuthContext =
  | { status: "signed_in"; identity: AuthIdentity; accessToken: string }
  /** No valid access token, but a refresh cookie that may still work. */
  | { status: "expired" }
  | { status: "signed_out" };

export type SessionCookies = {
  accessToken: string | undefined;
  refreshToken: string | undefined;
};

export async function resolveAuthContext(
  { accessToken, refreshToken }: SessionCookies,
  verifier: AccessTokenVerifier,
): Promise<AuthContext> {
  if (accessToken) {
    const identity = await verifier.verify(accessToken);
    if (identity) return { status: "signed_in", identity, accessToken };
  }
  return refreshToken ? { status: "expired" } : { status: "signed_out" };
}

/** The cookie names the API set on this request's origin (`__Host-` on HTTPS). */
async function isSecureRequest(): Promise<boolean> {
  const proto = (await headers()).get("x-forwarded-proto") ?? "";
  return proto.split(",")[0]?.trim() === "https";
}

/** Once per request, however many layouts and pages ask. */
export const getAuthContext = cache(async (): Promise<AuthContext> => {
  const names = sessionCookieNames(await isSecureRequest());
  const jar = await cookies();
  return resolveAuthContext(
    {
      accessToken: jar.get(names.access)?.value || undefined,
      refreshToken: jar.get(names.refresh)?.value || undefined,
    },
    accessTokenVerifier,
  );
});

/** Where a page sends a visitor it can't show, to come back to `path` after. */
export function signInRedirectPath(
  context: Exclude<AuthContext, { status: "signed_in" }>,
  path: string,
): string {
  const next = encodeURIComponent(path);
  return context.status === "expired"
    ? `/api/v1/auth/refresh?next=${next}`
    : `/login?next=${next}`;
}

/** The signed-in user for a protected page at `path`, or a redirect. */
export async function requireSignedIn(
  path: string,
): Promise<{ identity: AuthIdentity; accessToken: string }> {
  const context = await getAuthContext();
  if (context.status !== "signed_in") {
    redirect(signInRedirectPath(context, path));
  }
  return context;
}
