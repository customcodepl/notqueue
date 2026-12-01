import type { Context, MiddlewareHandler } from "hono";

import type {
  AccessTokenVerifier,
  AuthProvider,
} from "@/application/ports/auth-provider";
import type { AuthIdentity } from "@/core/auth/identity";
import type { Clock } from "@/core/time/clock";

import type { ApiEnv, AuthMethod } from "../context";
import { ApiProblem } from "../problems";
import {
  clearSessionCookies,
  readSessionCookies,
  setSessionCookies,
} from "../session-cookies";

export interface AuthenticateDeps {
  readonly verifier: AccessTokenVerifier;
  readonly provider: AuthProvider;
  readonly clock: Clock;
}

const BEARER = /^Bearer\s+(\S+)$/i;

/**
 * Puts the verified identity of the request in the context (ADR-0029): a
 * Bearer token, or the session cookies. An expired cookie session is
 * refreshed here and the new cookies go out with the response. It never
 * rejects a request: `requireAuth` does that for protected routes.
 */
export function authenticate(
  deps: AuthenticateDeps,
): MiddlewareHandler<ApiEnv> {
  return async (c, next) => {
    c.set("identity", null);
    c.set("accessToken", null);
    c.set("authMethod", null);

    const bearer = c.req.header("Authorization")?.match(BEARER)?.[1];
    if (bearer) {
      c.set("authMethod", "bearer");
      const identity = await deps.verifier.verify(bearer);
      if (identity) setIdentity(c, identity, bearer, "bearer");
      return next();
    }

    const { accessToken, refreshToken } = readSessionCookies(c);
    if (accessToken === undefined && refreshToken === undefined) {
      return next();
    }
    c.set("authMethod", "cookie");

    const identity = accessToken
      ? await deps.verifier.verify(accessToken)
      : null;
    if (identity) {
      setIdentity(c, identity, accessToken!, "cookie");
      return next();
    }

    if (refreshToken) {
      const refreshed = await deps.provider.refresh(refreshToken);
      if (refreshed.ok) {
        setSessionCookies(c, refreshed.session, deps.clock.now());
        setIdentity(
          c,
          refreshed.session.identity,
          refreshed.session.accessToken,
          "cookie",
        );
        return next();
      }
      if (refreshed.reason === "rate_limited") {
        throw new ApiProblem("rate_limited");
      }
    }
    // Expired or revoked: drop the dead cookies, continue signed out.
    clearSessionCookies(c);
    return next();
  };
}

function setIdentity(
  c: Context<ApiEnv>,
  identity: AuthIdentity,
  accessToken: string,
  method: AuthMethod,
): void {
  c.set("identity", identity);
  c.set("accessToken", accessToken);
  c.set("authMethod", method);
}

/** Rejects a request without a verified identity with 401 `unauthenticated`. */
export const requireAuth: MiddlewareHandler<ApiEnv> = async (c, next) => {
  if (!c.get("identity")) throw new ApiProblem("unauthenticated");
  await next();
};

/** The identity of a route behind `requireAuth`. */
export function identityOf(c: Context<ApiEnv>): AuthIdentity {
  const identity = c.get("identity");
  if (!identity) throw new ApiProblem("unauthenticated");
  return identity;
}
