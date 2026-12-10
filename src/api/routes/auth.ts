import { type RouteHandler, z } from "@hono/zod-openapi";

import { defineRoute } from "../access";

import type { SignInWithPassword } from "@/application/auth/sign-in";
import type { SignOut } from "@/application/auth/sign-out";
import { sanitizeNextPath } from "@/core/auth/next-path";
import type { Clock } from "@/core/time/clock";

import type { ApiEnv } from "../context";
import { ApiProblem, PROBLEM_CONTENT_TYPE } from "../problems";
import { Problem } from "../schemas/problem";
import { clearSessionCookies, setSessionCookies } from "../session-cookies";

// Browser sessions managed by the API (ADR-0029). Credentials go in the
// body, never the URL; responses carry no tokens, only HttpOnly cookies.

const problem = (description: string) => ({
  description,
  content: { [PROBLEM_CONTENT_TYPE]: { schema: Problem } },
});

/** Where a signed-in user lands by default. */
export const DEFAULT_SIGNED_IN_PATH = "/app";

export const SignInRequest = z
  .object({
    email: z.email().max(254).openapi({ example: "staff@example.com" }),
    password: z.string().min(1).max(256),
  })
  .openapi("SignInRequest");

export const signInRoute = defineRoute("public", {
  method: "post",
  path: "/auth/sign-in",
  summary: "Sign in with email and password",
  description:
    "Public. Sets the session cookies (HttpOnly) on success. The same `invalid_credentials` answers an unknown address and a wrong password.",
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: SignInRequest } },
    },
  },
  responses: {
    204: { description: "Signed in; session cookies set" },
    400: problem("Malformed request (`validation_failed`)"),
    401: problem("Wrong email or password (`invalid_credentials`)"),
    403: problem(
      "Email not confirmed (`email_not_confirmed`), or a request from another origin (`origin_mismatch`)",
    ),
    429: problem("Too many attempts (`rate_limited`)"),
    503: problem("The auth provider is unavailable (`auth_unavailable`)"),
  },
});

export function signInHandler(deps: {
  signIn: SignInWithPassword;
  clock: Clock;
}): RouteHandler<typeof signInRoute, ApiEnv> {
  return async (c) => {
    const { email, password } = c.req.valid("json");
    const result = await deps.signIn(email, password);
    if (!result.ok) throw new ApiProblem(result.reason);
    setSessionCookies(c, result.session, deps.clock.now());
    return c.body(null, 204);
  };
}

export const signOutRoute = defineRoute("public", {
  method: "post",
  path: "/auth/sign-out",
  summary: "Sign out",
  description:
    "Revokes the current session (cookie or Bearer) and clears the session cookies. Answers 204 also when nobody is signed in.",
  responses: {
    204: { description: "Signed out" },
    403: problem("A request from another origin (`origin_mismatch`)"),
    503: problem("The auth provider is unavailable (`auth_unavailable`)"),
  },
});

export function signOutHandler(deps: {
  signOut: SignOut;
}): RouteHandler<typeof signOutRoute, ApiEnv> {
  return async (c) => {
    await deps.signOut(c.get("accessToken"));
    clearSessionCookies(c);
    return c.body(null, 204);
  };
}

export const refreshRoute = defineRoute("public", {
  method: "get",
  path: "/auth/refresh",
  summary: "Refresh the browser session and go back",
  description:
    "For pages whose access cookie expired: the authentication middleware refreshes the cookie session, then this answers 303 to `next` (a same-origin path), or to `/login` when the session is gone. A GET, because pages reach it through a redirect.",
  request: {
    query: z.object({
      next: z.string().max(512).optional().openapi({ example: "/app" }),
    }),
  },
  responses: {
    303: { description: "Back to `next`, or to `/login`" },
  },
});

export const refreshHandler: RouteHandler<typeof refreshRoute, ApiEnv> = (
  c,
) => {
  const next = sanitizeNextPath(
    c.req.valid("query").next,
    DEFAULT_SIGNED_IN_PATH,
  );
  if (c.get("identity")) return c.redirect(next, 303);
  return c.redirect(`/login?next=${encodeURIComponent(next)}`, 303);
};
