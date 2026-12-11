import type { MiddlewareHandler } from "hono";

import type { IsOperator } from "@/application/platform/is-operator";

import type { ApiEnv } from "../context";
import { ApiProblem } from "../problems";

/**
 * Guards every `platform` route (ADR-0039): anonymous gets 401
 * `unauthenticated`, anyone signed in who isn't a platform admin 404
 * `not_found`, before the request body is validated.
 */
export function requireOperator(
  isOperator: IsOperator,
): MiddlewareHandler<ApiEnv> {
  return async (c, next) => {
    const identity = c.get("identity");
    if (!identity) throw new ApiProblem("unauthenticated");
    if (!(await isOperator(identity.userId))) {
      throw new ApiProblem("not_found");
    }
    await next();
  };
}
