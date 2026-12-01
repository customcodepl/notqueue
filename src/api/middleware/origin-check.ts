import type { MiddlewareHandler } from "hono";

import type { ApiEnv } from "../context";
import { ApiProblem } from "../problems";
import { requestOrigin } from "../request-origin";
import { hasSessionCookie } from "../session-cookies";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF protection for cookie sessions (F-AUTH-LOGIN decision 6), on top of
 * SameSite=Lax: an unsafe request from a browser must come from the app's
 * own origin. A foreign `Origin` is always rejected (also on sign-in, against
 * login CSRF); a missing one only when the request carries session cookies.
 * Bearer requests carry no ambient credentials and are not checked.
 */
export const originCheck: MiddlewareHandler<ApiEnv> = async (c, next) => {
  if (SAFE_METHODS.has(c.req.method)) return next();
  if (c.get("authMethod") === "bearer") return next();

  const origin = c.req.header("Origin");
  const own = requestOrigin(c);
  if (origin !== undefined && origin !== own) {
    throw new ApiProblem("origin_mismatch");
  }
  if (origin === undefined && hasSessionCookie(c)) {
    throw new ApiProblem("origin_mismatch");
  }
  return next();
};
