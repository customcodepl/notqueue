import { type RouteHandler, z } from "@hono/zod-openapi";

import { defineRoute } from "../access";

import type { ChangePassword } from "@/application/auth/change-password";
import type { GetMe } from "@/application/auth/get-me";

import type { ApiEnv } from "../context";
import { identityOf, requireAuth } from "../middleware/authenticate";
import { ApiProblem, PROBLEM_CONTENT_TYPE } from "../problems";
import { Locale } from "../schemas/locale";
import { Problem } from "../schemas/problem";

export const Me = z
  .object({
    userId: z.uuid(),
    email: z.email(),
    displayName: z.string().nullable(),
    locale: Locale.nullable().openapi({
      description:
        "The language the user chose, or null until they choose one.",
    }),
    isOperator: z.boolean().openapi({
      description:
        "Whether the user is a platform admin, who may open the operator console.",
    }),
  })
  .openapi("Me");

export const meRoute = defineRoute("user", {
  method: "get",
  path: "/me",
  summary: "The signed-in user",
  description: "Needs a session cookie or a Bearer token.",
  middleware: [requireAuth] as const,
  responses: {
    200: {
      description: "The signed-in user and their profile",
      content: { "application/json": { schema: Me } },
    },
    401: {
      description: "Not signed in (`unauthenticated`)",
      content: { [PROBLEM_CONTENT_TYPE]: { schema: Problem } },
    },
    503: {
      description: "The auth provider is unavailable (`auth_unavailable`)",
      content: { [PROBLEM_CONTENT_TYPE]: { schema: Problem } },
    },
  },
});

export function meHandler(deps: {
  getMe: GetMe;
}): RouteHandler<typeof meRoute, ApiEnv> {
  return async (c) => {
    const { identity, profile, isOperator } = await deps.getMe(identityOf(c));
    return c.json(
      {
        userId: identity.userId,
        email: identity.email,
        displayName: profile.displayName,
        locale: profile.locale,
        isOperator,
      },
      200,
    );
  };
}

export const ChangePasswordRequest = z
  .object({ password: z.string().min(1).max(256) })
  .openapi("ChangePasswordRequest");

export const changePasswordRoute = defineRoute("user", {
  method: "put",
  path: "/me/password",
  summary: "Set a new password",
  description:
    "Needs a session cookie or a Bearer token. At least 10 characters with a letter and a digit; a refused password answers `validation_failed` with the rule in `errors[0].code` (`too_short`, `too_long`, `needs_letter_and_digit` or `weak_password`).",
  middleware: [requireAuth] as const,
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: ChangePasswordRequest } },
    },
  },
  responses: {
    204: { description: "Password changed" },
    400: {
      description: "The password breaks the policy (`validation_failed`)",
      content: { [PROBLEM_CONTENT_TYPE]: { schema: Problem } },
    },
    401: {
      description: "Not signed in, or the session expired (`unauthenticated`)",
      content: { [PROBLEM_CONTENT_TYPE]: { schema: Problem } },
    },
    403: {
      description: "A request from another origin (`origin_mismatch`)",
      content: { [PROBLEM_CONTENT_TYPE]: { schema: Problem } },
    },
    503: {
      description: "The auth provider is unavailable (`auth_unavailable`)",
      content: { [PROBLEM_CONTENT_TYPE]: { schema: Problem } },
    },
  },
});

export function changePasswordHandler(deps: {
  changePassword: ChangePassword;
}): RouteHandler<typeof changePasswordRoute, ApiEnv> {
  return async (c) => {
    identityOf(c);
    const accessToken = c.get("accessToken");
    if (!accessToken) throw new ApiProblem("unauthenticated");
    const { password } = c.req.valid("json");
    const result = await deps.changePassword(accessToken, password);
    if (result.ok) return c.body(null, 204);
    if (result.reason === "session_expired") {
      throw new ApiProblem("unauthenticated");
    }
    throw new ApiProblem("validation_failed", {
      errors: [
        { path: "body.password", code: result.problem ?? "weak_password" },
      ],
    });
  };
}
