import { type RouteHandler, z } from "@hono/zod-openapi";

import type {
  AcceptInvitation,
  PreviewInvitation,
} from "@/application/invitations/accept-invitation";
import {
  AccountExistsError,
  AlreadyMemberError,
  InvalidInvitationError,
  InvitationClosedError,
  InvitationEmailMismatchError,
  InvitationExpiredError,
  InvitationLimitError,
  InvitationNotFoundError,
  InvitationPendingError,
  SignInRequiredError,
  WeakPasswordError,
} from "@/application/invitations/errors";
import type {
  CreateInvitation,
  ListInvitations,
  ResendInvitation,
  RevokeInvitation,
} from "@/application/invitations/manage-invitations";
import type { InvitationView } from "@/application/invitations/view";
import { EmailUnavailableError } from "@/application/ports/email-sender";
import { ALL_VENUES, selectedVenues } from "@/core/authz/venue-scope";
import { parseInvitationId } from "@/core/invitations/invitation";
import { isInvitationToken } from "@/core/invitations/token";
import { parseOrgId, parseVenueId } from "@/core/tenancy/ids";
import type { Clock } from "@/core/time/clock";

import { defineRoute } from "../access";
import type { ApiEnv } from "../context";
import { identityOf, requireAuth } from "../middleware/authenticate";
import { ApiProblem } from "../problems";
import { requestOrigin } from "../request-origin";
import { InvitationParams, OrgParams } from "../schemas/ids";
import { Locale, LocalizedText } from "../schemas/locale";
import { problemResponse } from "../schemas/problem";
import { Instant, toInstant, withServerTime } from "../schemas/time";
import { setSessionCookies } from "../session-cookies";
import { MemberRole } from "./memberships";

// Invitations (F-AUTH-INVITES, ADR-0036). Admin routes are tenant routes
// with `staff.manage`; the token holder's routes are public and take the
// organization and the token in the body, never in the URL.

/** The page the email links to; the token goes in its fragment. */
export const INVITE_PAGE_PATH = "/invite";

const FORBIDDEN =
  "Without `staff.manage` (`forbidden`), or the organization is suspended (`organization_suspended`)";

const NOT_FOUND =
  "Not a member of the organization (`not_found`); a member without `staff.manage` gets 403 `forbidden`";

/** Maps invitation errors to problems; anything else is rethrown. */
export function invitationProblem(error: unknown): never {
  if (error instanceof InvalidInvitationError) {
    const path =
      error.problem === "invalid_email"
        ? "body.email"
        : error.problem === "password_required"
          ? "body.password"
          : "body.venueIds";
    throw new ApiProblem("validation_failed", {
      errors: [{ path, code: error.problem }],
    });
  }
  if (error instanceof WeakPasswordError) {
    throw new ApiProblem("validation_failed", {
      errors: [{ path: "body.password", code: error.problem }],
    });
  }
  const codes = [
    [InvitationNotFoundError, "invitation_not_found"],
    [InvitationExpiredError, "invitation_expired"],
    [InvitationClosedError, "invitation_closed"],
    [InvitationPendingError, "invitation_pending"],
    [InvitationLimitError, "invitation_limit_reached"],
    [AlreadyMemberError, "already_member"],
    [AccountExistsError, "account_exists"],
    [InvitationEmailMismatchError, "invitation_email_mismatch"],
    [SignInRequiredError, "unauthenticated"],
    [EmailUnavailableError, "email_unavailable"],
  ] as const;
  for (const [type, code] of codes) {
    if (error instanceof type) throw new ApiProblem(code, { cause: error });
  }
  throw error;
}

async function mapped<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    invitationProblem(error);
  }
}

export const Invitation = z
  .object({
    invitationId: z.uuid(),
    email: z.string().openapi({ description: "The invited address (PII)." }),
    role: MemberRole,
    venueScope: z.enum(["all", "selected"]),
    venueIds: z.array(z.uuid()),
    expiresAt: Instant,
    expired: z.boolean(),
    createdAt: Instant,
  })
  .openapi("Invitation");

export function toInvitation(view: InvitationView) {
  return {
    invitationId: view.invitationId,
    email: view.email,
    role: view.role,
    venueScope: view.venueScope,
    venueIds: [...view.venueIds],
    expiresAt: toInstant(view.expiresAt),
    expired: view.expired,
    createdAt: toInstant(view.createdAt),
  };
}

export const CreateInvitationRequest = z
  .object({
    email: z.email().max(320).openapi({ example: "ola@example.com" }),
    role: MemberRole,
    venueScope: z.enum(["all", "selected"]),
    venueIds: z.array(z.uuid()).max(100).default([]),
    locale: Locale.openapi({ description: "The language of the email." }),
  })
  .openapi("CreateInvitationRequest");

const emailErrors = {
  409: problemResponse(
    "Already a member (`already_member`), a pending invitation to the address (`invitation_pending`), or too many pending invitations (`invitation_limit_reached`)",
  ),
  503: problemResponse(
    "The email couldn't be sent (`email_unavailable`); nothing was kept",
  ),
};

export const createInvitationRoute = defineRoute("tenant", {
  method: "post",
  path: "/orgs/{orgId}/invitations",
  summary: "Invite someone to the organization",
  description:
    "Creates a pending invitation valid for 7 days and emails its link in `locale`. An admin always gets every venue; `selected` needs at least one of the organization's venues. Permission `staff.manage`.",
  middleware: [requireAuth] as const,
  request: {
    params: OrgParams,
    body: {
      required: true,
      content: { "application/json": { schema: CreateInvitationRequest } },
    },
  },
  responses: {
    201: {
      description: "Invited; the email was sent",
      content: { "application/json": { schema: Invitation } },
    },
    400: problemResponse(
      "Invalid terms (`validation_failed`, with `invalid_email`, `scope_not_allowed`, `no_venues` or `unknown_venue`)",
    ),
    401: problemResponse("Not signed in (`unauthenticated`)"),
    403: problemResponse(FORBIDDEN),
    404: problemResponse(NOT_FOUND),
    ...emailErrors,
  },
});

export const listInvitationsRoute = defineRoute("tenant", {
  method: "get",
  path: "/orgs/{orgId}/invitations",
  summary: "Pending invitations",
  description:
    "Pending invitations, oldest first; expired ones are flagged and can be resent or revoked. Permission `staff.manage`.",
  middleware: [requireAuth] as const,
  request: { params: OrgParams },
  responses: {
    200: {
      description: "The pending invitations",
      content: {
        "application/json": {
          schema: withServerTime(
            z.object({ invitations: z.array(Invitation) }),
          ).openapi("InvitationList"),
        },
      },
    },
    401: problemResponse("Not signed in (`unauthenticated`)"),
    403: problemResponse(FORBIDDEN),
    404: problemResponse(NOT_FOUND),
  },
});

const invitationStateErrors = {
  404: problemResponse(
    `No such invitation in the organization (\`invitation_not_found\`). ${NOT_FOUND}`,
  ),
  410: problemResponse("Accepted or revoked (`invitation_closed`)"),
};

export const resendInvitationRoute = defineRoute("tenant", {
  method: "post",
  path: "/orgs/{orgId}/invitations/{invitationId}/resend",
  summary: "Resend an invitation",
  description:
    "Emails a new link and gives the invitation 7 more days; the old link stops working. Works on an expired invitation too, which then counts towards the 50 open invitations again. Permission `staff.manage`.",
  middleware: [requireAuth] as const,
  request: { params: InvitationParams },
  responses: {
    200: {
      description: "Resent",
      content: { "application/json": { schema: Invitation } },
    },
    401: problemResponse("Not signed in (`unauthenticated`)"),
    403: problemResponse(FORBIDDEN),
    ...invitationStateErrors,
    409: problemResponse(
      "The invitation has expired and 50 are open already (`invitation_limit_reached`)",
    ),
    503: emailErrors[503],
  },
});

export const revokeInvitationRoute = defineRoute("tenant", {
  method: "delete",
  path: "/orgs/{orgId}/invitations/{invitationId}",
  summary: "Revoke an invitation",
  description:
    "Its link stops working. The row is kept until F-GDPR-DATA deletes it. Permission `staff.manage`.",
  middleware: [requireAuth] as const,
  request: { params: InvitationParams },
  responses: {
    204: { description: "Revoked" },
    401: problemResponse("Not signed in (`unauthenticated`)"),
    403: problemResponse(FORBIDDEN),
    ...invitationStateErrors,
  },
});

const InvitationToken = z
  .string()
  .refine(isInvitationToken, { message: "Not an invitation token" })
  .openapi({ description: "The token from the link's fragment. A secret." });

export const InvitationLinkRequest = z
  .object({ orgId: z.uuid(), token: InvitationToken })
  .openapi("InvitationLinkRequest");

const linkErrors = {
  400: problemResponse(
    "A malformed organization ID or token (`validation_failed`)",
  ),
  404: problemResponse(
    "No such invitation in that organization (`invitation_not_found`)",
  ),
  403: problemResponse(
    "The organization is suspended (`organization_suspended`)",
  ),
  410: problemResponse(
    "Expired (`invitation_expired`), or accepted or revoked (`invitation_closed`)",
  ),
};

export const InvitationPreview = withServerTime(
  z.object({
    organizationName: z.string(),
    role: MemberRole,
    venueNames: z.array(LocalizedText).openapi({
      description: "The venues of a `selected` scope; empty for every venue.",
    }),
    email: z.string().openapi({ description: "The invited address (PII)." }),
    accountExists: z.boolean(),
    expiresAt: Instant,
  }),
).openapi("InvitationPreview");

export const previewInvitationRoute = defineRoute("public", {
  method: "post",
  path: "/invitations/preview",
  summary: "What an invitation offers",
  description:
    "Public: holding the token is the authorization (ADR-0036). A POST, so the token stays out of URLs and logs.",
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: InvitationLinkRequest } },
    },
  },
  responses: {
    200: {
      description: "The invitation",
      content: { "application/json": { schema: InvitationPreview } },
    },
    ...linkErrors,
    503: problemResponse(
      "The auth provider is unavailable (`auth_unavailable`)",
    ),
  },
});

export const AcceptInvitationRequest = InvitationLinkRequest.extend({
  password: z.string().min(1).max(256).optional().openapi({
    description:
      "For a new account, when nobody is signed in: at least 10 characters with a letter and a digit.",
  }),
}).openapi("AcceptInvitationRequest");

export const acceptInvitationRoute = defineRoute("public", {
  method: "post",
  path: "/invitations/accept",
  summary: "Accept an invitation",
  description:
    "Signed in (cookie or Bearer): accepts for the caller, whose address must be the invited one. Not signed in: creates the account with `password` and signs it in (session cookies). When the address already has an account, sign in first (401).",
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: AcceptInvitationRequest } },
    },
  },
  responses: {
    200: {
      description: "Accepted; the caller is a member of `orgId`",
      content: {
        "application/json": {
          schema: z.object({ orgId: z.uuid() }).openapi("AcceptedInvitation"),
        },
      },
    },
    ...linkErrors,
    400: problemResponse(
      "A malformed request, or a missing or refused password (`validation_failed`, with `password_required`, `too_short`, `too_long`, `needs_letter_and_digit` or `weak_password`)",
    ),
    401: problemResponse(
      "The address has an account: sign in first (`unauthenticated`)",
    ),
    403: problemResponse(
      "Signed in as another address (`invitation_email_mismatch`), the organization is suspended (`organization_suspended`), or a request from another origin (`origin_mismatch`)",
    ),
    409: problemResponse(
      "Already a member (`already_member`), or the account was created meanwhile (`account_exists`)",
    ),
    503: problemResponse(
      "The auth provider is unavailable (`auth_unavailable`)",
    ),
  },
});

/** The `/invite` page on the request's own origin. */
export function inviteUrl(c: Parameters<typeof requestOrigin>[0]): string {
  return `${requestOrigin(c)}${INVITE_PAGE_PATH}`;
}

export function createInvitationHandler(deps: {
  createInvitation: CreateInvitation;
}): RouteHandler<typeof createInvitationRoute, ApiEnv> {
  return async (c) => {
    const { orgId } = c.req.valid("param");
    const body = c.req.valid("json");
    const view = await mapped(() =>
      deps.createInvitation(identityOf(c).userId, parseOrgId(orgId), {
        email: body.email,
        role: body.role,
        venueScope:
          body.venueScope === "all"
            ? ALL_VENUES
            : selectedVenues(body.venueIds.map(parseVenueId)),
        locale: body.locale,
        inviteUrl: inviteUrl(c),
      }),
    );
    return c.json(toInvitation(view), 201);
  };
}

export function listInvitationsHandler(deps: {
  listInvitations: ListInvitations;
}): RouteHandler<typeof listInvitationsRoute, ApiEnv> {
  return async (c) => {
    const { orgId } = c.req.valid("param");
    const { invitations, now } = await deps.listInvitations(
      identityOf(c).userId,
      parseOrgId(orgId),
    );
    return c.json(
      {
        invitations: invitations.map(toInvitation),
        serverTime: toInstant(now),
      },
      200,
    );
  };
}

export function resendInvitationHandler(deps: {
  resendInvitation: ResendInvitation;
}): RouteHandler<typeof resendInvitationRoute, ApiEnv> {
  return async (c) => {
    const { orgId, invitationId } = c.req.valid("param");
    const view = await mapped(() =>
      deps.resendInvitation(
        identityOf(c).userId,
        parseOrgId(orgId),
        parseInvitationId(invitationId),
        inviteUrl(c),
      ),
    );
    return c.json(toInvitation(view), 200);
  };
}

export function revokeInvitationHandler(deps: {
  revokeInvitation: RevokeInvitation;
}): RouteHandler<typeof revokeInvitationRoute, ApiEnv> {
  return async (c) => {
    const { orgId, invitationId } = c.req.valid("param");
    await mapped(() =>
      deps.revokeInvitation(
        identityOf(c).userId,
        parseOrgId(orgId),
        parseInvitationId(invitationId),
      ),
    );
    return c.body(null, 204);
  };
}

export function previewInvitationHandler(deps: {
  previewInvitation: PreviewInvitation;
}): RouteHandler<typeof previewInvitationRoute, ApiEnv> {
  return async (c) => {
    const { orgId, token } = c.req.valid("json");
    if (!isInvitationToken(token)) throw new ApiProblem("validation_failed");
    const preview = await mapped(() =>
      deps.previewInvitation(parseOrgId(orgId), token),
    );
    return c.json(
      {
        organizationName: preview.organizationName,
        role: preview.role,
        venueNames: [...preview.venueNames],
        email: preview.email,
        accountExists: preview.accountExists,
        expiresAt: toInstant(preview.expiresAt),
        serverTime: toInstant(preview.now),
      },
      200,
    );
  };
}

export function acceptInvitationHandler(deps: {
  acceptInvitation: AcceptInvitation;
  clock: Clock;
}): RouteHandler<typeof acceptInvitationRoute, ApiEnv> {
  return async (c) => {
    const { orgId, token, password } = c.req.valid("json");
    if (!isInvitationToken(token)) throw new ApiProblem("validation_failed");
    const result = await mapped(() =>
      deps.acceptInvitation({
        orgId: parseOrgId(orgId),
        token,
        identity: c.get("identity") ?? null,
        password,
      }),
    );
    if (result.session) {
      setSessionCookies(c, result.session, deps.clock.now());
    }
    return c.json({ orgId: result.orgId }, 200);
  };
}
