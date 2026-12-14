import { type RouteHandler, z } from "@hono/zod-openapi";

import type { CreateTenant } from "@/application/platform/create-tenant";
import {
  InvalidTenantError,
  VenueSlugTakenError,
} from "@/application/platform/errors";
import type {
  InviteOrganizationAdmin,
  ResendOrganizationInvitation,
  RevokeOrganizationInvitation,
} from "@/application/platform/organization-invitations";
import type {
  AddVenue,
  GetOrganizationDetails,
  OrganizationDetails,
  ListOrganizations,
  SetVenueStatus,
  UpdateOrganization,
} from "@/application/platform/organizations";
import { parseInvitationId } from "@/core/invitations/invitation";
import { parseOrgId, parseVenueId } from "@/core/tenancy/ids";
import {
  MAX_RETENTION_DAYS,
  MIN_RETENTION_DAYS,
} from "@/core/tenancy/retention";
import type { Venue } from "@/core/tenancy/venue";

import { defineRoute } from "../access";
import type { ApiEnv } from "../context";
import { identityOf, requireAuth } from "../middleware/authenticate";
import { ApiProblem } from "../problems";
import { InvitationParams, OrgParams, VenueParams } from "../schemas/ids";
import { Locale, LocalizedText } from "../schemas/locale";
import { problemResponse } from "../schemas/problem";
import { Instant, toInstant, withServerTime } from "../schemas/time";
import {
  Invitation,
  invitationProblem,
  inviteUrl,
  toInvitation,
} from "./invitations";

// The operator console (F-PLATFORM-CONSOLE, ADR-0039): `platform` routes
// under `/platform/…`. `createApi` puts `requireOperator` in front of them,
// so anyone signed in who isn't a platform admin gets 404 before the
// request is validated, and anonymous callers 401.

const GUARD = {
  401: problemResponse("Not signed in (`unauthenticated`)"),
  404: problemResponse(
    "Not a platform admin, or no such organization, venue or invitation (`not_found`)",
  ),
};

const RecordStatus = z.enum(["active", "suspended"]).openapi("RecordStatus", {
  description:
    "`suspended`: the organization's members get 403 `organization_suspended`, or the venue is closed to customers (ADR-0041).",
});

const Name = z.string().max(500).openapi({
  description: "Trimmed; 1 to 120 characters (`blank`, `too_long`).",
});

/** Plain strings: the use case reports `invalid_slug` and `invalid_time_zone`. */
const VenueInput = z
  .object({
    name: Name,
    slug: z.string().max(100).openapi({
      description:
        "Lowercase letters, digits and inner hyphens, 3 to 50 characters; unique across all organizations (`invalid_slug`, 409 `venue_slug_taken`).",
      example: "bistro-rynek",
    }),
    timezone: z.string().max(100).openapi({
      description:
        "An IANA timezone name such as `Europe/Warsaw` (`invalid_time_zone`).",
      example: "Europe/Warsaw",
    }),
    defaultLocale: Locale,
  })
  .openapi("PlatformVenueInput");

export const PlatformVenue = z
  .object({
    venueId: z.uuid(),
    slug: z.string(),
    name: LocalizedText,
    status: RecordStatus,
    timezone: z.string(),
    defaultLocale: Locale,
  })
  .openapi("PlatformVenue");

function toVenue(venue: Venue) {
  return {
    venueId: venue.id,
    slug: venue.slug,
    name: venue.name,
    status: venue.status,
    timezone: venue.settings.timezone,
    defaultLocale: venue.settings.defaultLocale,
  };
}

export const PlatformOrganizationSchema = z
  .object({
    orgId: z.uuid(),
    name: z.string(),
    status: RecordStatus,
    retentionDays: z.number().int(),
    createdAt: Instant,
  })
  .openapi("PlatformOrganization");

function toOrganization(organization: OrganizationDetails["organization"]) {
  return {
    orgId: organization.id,
    name: organization.name,
    status: organization.status,
    retentionDays: organization.retentionDays,
    createdAt: toInstant(organization.createdAt),
  };
}

/** Maps operator errors to problems; anything else is rethrown. */
function platformProblem(error: unknown): never {
  if (error instanceof InvalidTenantError) {
    throw new ApiProblem("validation_failed", {
      errors: error.errors.map(({ field, problem }) => ({
        path: `body.${field}`,
        code: problem,
      })),
    });
  }
  if (error instanceof VenueSlugTakenError) {
    throw new ApiProblem("venue_slug_taken", { cause: error });
  }
  invitationProblem(error);
}

async function mapped<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    platformProblem(error);
  }
}

// ---- Organizations ----

export const listOrganizationsRoute = defineRoute("platform", {
  method: "get",
  path: "/platform/organizations",
  summary: "Every organization",
  description:
    "Ordered by name, with venue and active member counts. Platform admins only; audited (ADR-0035).",
  middleware: [requireAuth] as const,
  responses: {
    200: {
      description: "The organizations",
      content: {
        "application/json": {
          schema: z
            .object({
              organizations: z.array(
                z.object({
                  orgId: z.uuid(),
                  name: z.string(),
                  status: RecordStatus,
                  venueCount: z.number().int(),
                  memberCount: z.number().int(),
                  createdAt: Instant,
                }),
              ),
            })
            .openapi("OrganizationList"),
        },
      },
    },
    ...GUARD,
  },
});

export const CreateTenantRequest = z
  .object({
    name: Name,
    venue: VenueInput,
    admin: z.object({
      email: z.string().max(320).openapi({ example: "ola@example.com" }),
      locale: Locale.openapi({ description: "The language of the email." }),
    }),
  })
  .openapi("CreateTenantRequest");

const emailUnavailable = problemResponse(
  "The email couldn't be sent (`email_unavailable`), or the auth provider is unavailable (`auth_unavailable`); nothing was kept",
);

export const createTenantRoute = defineRoute("platform", {
  method: "post",
  path: "/platform/organizations",
  summary: "Create a tenant",
  description:
    "Creates the organization, its first venue and an invitation of its first admin (every venue) in one transaction, and emails the link last: a taken slug or a failed email leaves nothing (F-PLATFORM-CONSOLE decision 7).",
  middleware: [requireAuth] as const,
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: CreateTenantRequest } },
    },
  },
  responses: {
    201: {
      description: "Created; the invitation was sent",
      content: {
        "application/json": {
          schema: z
            .object({
              orgId: z.uuid(),
              venueId: z.uuid(),
              invitation: Invitation,
            })
            .openapi("CreatedTenant"),
        },
      },
    },
    400: problemResponse(
      "Invalid fields (`validation_failed`, one error per field: `blank`, `too_long`, `invalid_slug`, `invalid_time_zone`, `invalid_email`)",
    ),
    ...GUARD,
    409: problemResponse("The slug is taken (`venue_slug_taken`)"),
    503: emailUnavailable,
  },
});

export const getOrganizationRoute = defineRoute("platform", {
  method: "get",
  path: "/platform/organizations/{orgId}",
  summary: "One organization, as the operator manages it",
  description:
    "With its venues (by slug), active member count and pending invitations (expired ones flagged). Audited as a view.",
  middleware: [requireAuth] as const,
  request: { params: OrgParams },
  responses: {
    200: {
      description: "The organization",
      content: {
        "application/json": {
          schema: withServerTime(
            PlatformOrganizationSchema.extend({
              venues: z.array(PlatformVenue),
              memberCount: z.number().int(),
              invitations: z.array(Invitation),
            }),
          ).openapi("PlatformOrganizationDetails"),
        },
      },
    },
    400: problemResponse("A malformed ID (`validation_failed`)"),
    ...GUARD,
  },
});

export const UpdateOrganizationRequest = z
  .object({
    status: RecordStatus.optional(),
    retentionDays: z
      .number()
      .optional()
      .openapi({
        description: `Days before customer PII is anonymized, ${MIN_RETENTION_DAYS} to ${MAX_RETENTION_DAYS} (\`out_of_range\`).`,
      }),
  })
  .openapi("UpdateOrganizationRequest");

export const updateOrganizationRoute = defineRoute("platform", {
  method: "patch",
  path: "/platform/organizations/{orgId}",
  summary: "Suspend, reactivate or set retention days",
  description:
    "Both fields in one transaction; a value the organization already has changes nothing. Suspension follows ADR-0041.",
  middleware: [requireAuth] as const,
  request: {
    params: OrgParams,
    body: {
      required: true,
      content: { "application/json": { schema: UpdateOrganizationRequest } },
    },
  },
  responses: {
    200: {
      description: "The organization after the change",
      content: { "application/json": { schema: PlatformOrganizationSchema } },
    },
    400: problemResponse(
      "A malformed request, or retention days out of range (`validation_failed` with `out_of_range`)",
    ),
    ...GUARD,
  },
});

// ---- Venues ----

export const addVenueRoute = defineRoute("platform", {
  method: "post",
  path: "/platform/organizations/{orgId}/venues",
  summary: "Add a venue",
  description:
    "Every setting but the name, slug, timezone and default language takes its default.",
  middleware: [requireAuth] as const,
  request: {
    params: OrgParams,
    body: {
      required: true,
      content: { "application/json": { schema: VenueInput } },
    },
  },
  responses: {
    201: {
      description: "Added",
      content: { "application/json": { schema: PlatformVenue } },
    },
    400: problemResponse(
      "Invalid fields (`validation_failed`: `blank`, `too_long`, `invalid_slug`, `invalid_time_zone`)",
    ),
    ...GUARD,
    409: problemResponse("The slug is taken (`venue_slug_taken`)"),
  },
});

export const updateVenueRoute = defineRoute("platform", {
  method: "patch",
  path: "/platform/organizations/{orgId}/venues/{venueId}",
  summary: "Suspend or reactivate a venue",
  description:
    "Its organization's staff still see it; public flows refuse it (ADR-0041).",
  middleware: [requireAuth] as const,
  request: {
    params: VenueParams,
    body: {
      required: true,
      content: {
        "application/json": {
          schema: z
            .object({ status: RecordStatus })
            .openapi("UpdateVenueRequest"),
        },
      },
    },
  },
  responses: {
    200: {
      description: "The venue after the change",
      content: { "application/json": { schema: PlatformVenue } },
    },
    400: problemResponse("A malformed request (`validation_failed`)"),
    ...GUARD,
  },
});

// ---- Invitations ----

export const InviteAdminRequest = z
  .object({
    email: z.email().max(320).openapi({ example: "ola@example.com" }),
    locale: Locale.openapi({ description: "The language of the email." }),
  })
  .openapi("InviteAdminRequest");

const invitationConflicts = problemResponse(
  "Already a member (`already_member`), a pending invitation to the address (`invitation_pending`), or too many pending invitations (`invitation_limit_reached`)",
);

export const inviteAdminRoute = defineRoute("platform", {
  method: "post",
  path: "/platform/organizations/{orgId}/invitations",
  summary: "Invite an admin of the organization",
  description:
    "As F-AUTH-INVITES, with the role `admin` and every venue (F-PLATFORM-CONSOLE decision 6).",
  middleware: [requireAuth] as const,
  request: {
    params: OrgParams,
    body: {
      required: true,
      content: { "application/json": { schema: InviteAdminRequest } },
    },
  },
  responses: {
    201: {
      description: "Invited; the email was sent",
      content: { "application/json": { schema: Invitation } },
    },
    400: problemResponse("An invalid address (`validation_failed`)"),
    ...GUARD,
    409: invitationConflicts,
    503: emailUnavailable,
  },
});

export const resendAdminInvitationRoute = defineRoute("platform", {
  method: "post",
  path: "/platform/organizations/{orgId}/invitations/{invitationId}/resend",
  summary: "Resend an invitation of the organization",
  description:
    "Emails a new link and gives the invitation 7 more days; the old link stops working. An expired invitation then counts towards the 50 open invitations again.",
  middleware: [requireAuth] as const,
  request: { params: InvitationParams },
  responses: {
    200: {
      description: "Resent",
      content: { "application/json": { schema: Invitation } },
    },
    ...GUARD,
    409: problemResponse(
      "The invitation has expired and 50 are open already (`invitation_limit_reached`)",
    ),
    410: problemResponse("Accepted or revoked (`invitation_closed`)"),
    503: emailUnavailable,
  },
});

export const revokeAdminInvitationRoute = defineRoute("platform", {
  method: "delete",
  path: "/platform/organizations/{orgId}/invitations/{invitationId}",
  summary: "Revoke an invitation of the organization",
  description: "Its link stops working.",
  middleware: [requireAuth] as const,
  request: { params: InvitationParams },
  responses: {
    204: { description: "Revoked" },
    ...GUARD,
    410: problemResponse("Accepted or revoked (`invitation_closed`)"),
  },
});

// ---- Handlers ----

export function listOrganizationsHandler(deps: {
  listOrganizations: ListOrganizations;
}): RouteHandler<typeof listOrganizationsRoute, ApiEnv> {
  return async (c) => {
    const organizations = await deps.listOrganizations(identityOf(c).userId);
    return c.json(
      {
        organizations: organizations.map((org) => ({
          orgId: org.id,
          name: org.name,
          status: org.status,
          venueCount: org.venueCount,
          memberCount: org.memberCount,
          createdAt: toInstant(org.createdAt),
        })),
      },
      200,
    );
  };
}

export function createTenantHandler(deps: {
  createTenant: CreateTenant;
}): RouteHandler<typeof createTenantRoute, ApiEnv> {
  return async (c) => {
    const body = c.req.valid("json");
    const created = await mapped(() =>
      deps.createTenant(identityOf(c).userId, {
        name: body.name,
        venue: body.venue,
        admin: body.admin,
        inviteUrl: inviteUrl(c),
      }),
    );
    return c.json(
      {
        orgId: created.orgId,
        venueId: created.venueId,
        invitation: toInvitation(created.invitation),
      },
      201,
    );
  };
}

export function getOrganizationHandler(deps: {
  getOrganizationDetails: GetOrganizationDetails;
}): RouteHandler<typeof getOrganizationRoute, ApiEnv> {
  return async (c) => {
    const { orgId } = c.req.valid("param");
    const details = await deps.getOrganizationDetails(
      identityOf(c).userId,
      parseOrgId(orgId),
    );
    return c.json(
      {
        ...toOrganization(details.organization),
        venues: details.venues.map(toVenue),
        memberCount: details.memberCount,
        invitations: details.invitations.map(toInvitation),
        serverTime: toInstant(details.now),
      },
      200,
    );
  };
}

export function updateOrganizationHandler(deps: {
  updateOrganization: UpdateOrganization;
}): RouteHandler<typeof updateOrganizationRoute, ApiEnv> {
  return async (c) => {
    const { orgId } = c.req.valid("param");
    const body = c.req.valid("json");
    const organization = await mapped(() =>
      deps.updateOrganization(identityOf(c).userId, parseOrgId(orgId), body),
    );
    return c.json(toOrganization(organization), 200);
  };
}

export function addVenueHandler(deps: {
  addVenue: AddVenue;
}): RouteHandler<typeof addVenueRoute, ApiEnv> {
  return async (c) => {
    const { orgId } = c.req.valid("param");
    const venue = await mapped(() =>
      deps.addVenue(
        identityOf(c).userId,
        parseOrgId(orgId),
        c.req.valid("json"),
      ),
    );
    return c.json(toVenue(venue), 201);
  };
}

export function updateVenueHandler(deps: {
  setVenueStatus: SetVenueStatus;
}): RouteHandler<typeof updateVenueRoute, ApiEnv> {
  return async (c) => {
    const { orgId, venueId } = c.req.valid("param");
    const venue = await deps.setVenueStatus(
      identityOf(c).userId,
      parseOrgId(orgId),
      parseVenueId(venueId),
      c.req.valid("json").status,
    );
    return c.json(toVenue(venue), 200);
  };
}

export function inviteAdminHandler(deps: {
  inviteOrganizationAdmin: InviteOrganizationAdmin;
}): RouteHandler<typeof inviteAdminRoute, ApiEnv> {
  return async (c) => {
    const { orgId } = c.req.valid("param");
    const body = c.req.valid("json");
    const view = await mapped(() =>
      deps.inviteOrganizationAdmin(identityOf(c).userId, parseOrgId(orgId), {
        ...body,
        inviteUrl: inviteUrl(c),
      }),
    );
    return c.json(toInvitation(view), 201);
  };
}

export function resendAdminInvitationHandler(deps: {
  resendOrganizationInvitation: ResendOrganizationInvitation;
}): RouteHandler<typeof resendAdminInvitationRoute, ApiEnv> {
  return async (c) => {
    const { orgId, invitationId } = c.req.valid("param");
    const view = await mapped(() =>
      deps.resendOrganizationInvitation(
        identityOf(c).userId,
        parseOrgId(orgId),
        parseInvitationId(invitationId),
        inviteUrl(c),
      ),
    );
    return c.json(toInvitation(view), 200);
  };
}

export function revokeAdminInvitationHandler(deps: {
  revokeOrganizationInvitation: RevokeOrganizationInvitation;
}): RouteHandler<typeof revokeAdminInvitationRoute, ApiEnv> {
  return async (c) => {
    const { orgId, invitationId } = c.req.valid("param");
    await mapped(() =>
      deps.revokeOrganizationInvitation(
        identityOf(c).userId,
        parseOrgId(orgId),
        parseInvitationId(invitationId),
      ),
    );
    return c.body(null, 204);
  };
}
