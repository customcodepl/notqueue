import { type RouteHandler, z } from "@hono/zod-openapi";

import { defineRoute } from "../access";
import type { Context } from "hono";

import type {
  CompleteEmailLink,
  SendPasswordReset,
  SendSignInLink,
} from "@/application/auth/email-links";
import type { Clock } from "@/core/time/clock";

import type { ApiEnv } from "../context";
import { ApiProblem, PROBLEM_CONTENT_TYPE } from "../problems";
import { Locale } from "../schemas/locale";
import { requestOrigin } from "../request-origin";
import { Problem } from "../schemas/problem";
import { setSessionCookies } from "../session-cookies";
import { DEFAULT_SIGNED_IN_PATH } from "./auth";

// Sign-in and reset links by email (ADR-0029, ADR-0031). The link points at
// the callback on the origin that asked for it, so it works on every
// preview; Supabase Auth's redirect allow-list limits which origins those are.

const problem = (description: string) => ({
  description,
  content: { [PROBLEM_CONTENT_TYPE]: { schema: Problem } },
});

export const CALLBACK_PATH = "/api/v1/auth/callback";
/** Where a password reset link lands, signed in, to choose the new password. */
export const SET_PASSWORD_PATH = "/account/password";

export const LinkRequest = z
  .object({
    email: z.email().max(254).openapi({ example: "staff@example.com" }),
    locale: Locale,
  })
  .openapi("LinkRequest");

const linkResponses = {
  202: {
    description:
      "Accepted. The same answer whether or not the address has an account.",
  },
  400: problem("Malformed request (`validation_failed`)"),
  403: problem("A request from another origin (`origin_mismatch`)"),
  429: problem("Too many emails (`rate_limited`)"),
  503: problem("The auth provider is unavailable (`auth_unavailable`)"),
};

const linkBody = {
  body: {
    required: true,
    content: { "application/json": { schema: LinkRequest } },
  },
};

export const emailLinkRoute = defineRoute("public", {
  method: "post",
  path: "/auth/email-link",
  summary: "Email a sign-in link",
  description: "Public. The link signs the user in once, within 15 minutes.",
  request: linkBody,
  responses: linkResponses,
});

export const passwordResetRoute = defineRoute("public", {
  method: "post",
  path: "/auth/password-reset",
  summary: "Email a password reset link",
  description: `Public. The link signs the user in and opens \`${SET_PASSWORD_PATH}\`.`,
  request: linkBody,
  responses: linkResponses,
});

function callbackUrl(c: Context): string {
  return `${requestOrigin(c)}${CALLBACK_PATH}`;
}

export function emailLinkHandler(deps: {
  sendSignInLink: SendSignInLink;
}): RouteHandler<typeof emailLinkRoute, ApiEnv> {
  return async (c) => {
    const { email, locale } = c.req.valid("json");
    const result = await deps.sendSignInLink({
      email,
      locale,
      callbackUrl: callbackUrl(c),
    });
    if (!result.ok) throw new ApiProblem("rate_limited");
    return c.body(null, 202);
  };
}

export function passwordResetHandler(deps: {
  sendPasswordReset: SendPasswordReset;
}): RouteHandler<typeof passwordResetRoute, ApiEnv> {
  return async (c) => {
    const { email, locale } = c.req.valid("json");
    const result = await deps.sendPasswordReset({
      email,
      locale,
      callbackUrl: callbackUrl(c),
    });
    if (!result.ok) throw new ApiProblem("rate_limited");
    return c.body(null, 202);
  };
}

export const callbackRoute = defineRoute("public", {
  method: "get",
  path: "/auth/callback",
  summary: "Complete an email link",
  description: `Where sign-in and reset links point. Sets the session cookies and answers 303 to \`${DEFAULT_SIGNED_IN_PATH}\` (a reset link: \`${SET_PASSWORD_PATH}\`); a used or expired link goes to \`/login?error=link_invalid\`.`,
  request: {
    query: z.object({
      token_hash: z.string().min(1).max(512),
      type: z.enum(["magiclink", "recovery"]),
    }),
  },
  responses: {
    303: { description: "Signed in, or back to `/login` with an error" },
  },
});

export function callbackHandler(deps: {
  completeEmailLink: CompleteEmailLink;
  clock: Clock;
}): RouteHandler<typeof callbackRoute, ApiEnv> {
  return async (c) => {
    const { token_hash: tokenHash, type } = c.req.valid("query");
    const result = await deps.completeEmailLink(tokenHash, type);
    if (!result.ok) {
      const error =
        result.reason === "rate_limited" ? "rate_limited" : "link_invalid";
      return c.redirect(`/login?error=${error}`, 303);
    }
    setSessionCookies(c, result.session, deps.clock.now());
    return c.redirect(
      type === "recovery" ? SET_PASSWORD_PATH : DEFAULT_SIGNED_IN_PATH,
      303,
    );
  };
}
