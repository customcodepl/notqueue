import { createRoute, type RouteHandler, z } from "@hono/zod-openapi";

import type { GetMe } from "@/application/auth/get-me";

import type { ApiEnv } from "../context";
import { identityOf, requireAuth } from "../middleware/authenticate";
import { PROBLEM_CONTENT_TYPE } from "../problems";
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
  })
  .openapi("Me");

export const meRoute = createRoute({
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
    const { identity, profile } = await deps.getMe(identityOf(c));
    return c.json(
      {
        userId: identity.userId,
        email: identity.email,
        displayName: profile.displayName,
        locale: profile.locale,
      },
      200,
    );
  };
}
