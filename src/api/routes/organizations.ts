import { type RouteHandler, z } from "@hono/zod-openapi";

import type { GetOrganization } from "@/application/tenancy/get-organization";
import type { GetVenue } from "@/application/tenancy/get-venue";
import { parseOrgId, parseVenueId } from "@/core/tenancy/ids";

import { defineRoute } from "../access";
import type { ApiEnv } from "../context";
import { identityOf, requireAuth } from "../middleware/authenticate";
import { OrgParams, VenueParams } from "../schemas/ids";
import { Locale, LocalizedText } from "../schemas/locale";
import { problemResponse } from "../schemas/problem";
import { IanaTimeZone, WallClockTime } from "../schemas/time";
import { MemberRole } from "./memberships";

// Tenant routes (ADR-0033): the organization is in the path, and a caller
// who isn't an active member gets 404 whether or not it exists.

const NOT_FOUND =
  "Not a member of the organization, or the venue is outside the caller's scope or doesn't exist (`not_found`)";

export const OrganizationDetail = z
  .object({
    orgId: z.uuid(),
    name: z.string(),
    role: MemberRole,
    venues: z.array(
      z.object({ venueId: z.uuid(), slug: z.string(), name: LocalizedText }),
    ),
  })
  .openapi("OrganizationDetail");

export const organizationRoute = defineRoute("tenant", {
  method: "get",
  path: "/orgs/{orgId}",
  summary: "One of the caller's organizations",
  description:
    "The organization, the caller's role, and the venues in the caller's scope (ordered by slug). Permission `org.read`.",
  middleware: [requireAuth] as const,
  request: { params: OrgParams },
  responses: {
    200: {
      description: "The organization",
      content: { "application/json": { schema: OrganizationDetail } },
    },
    400: problemResponse("A malformed ID (`validation_failed`)"),
    401: problemResponse("Not signed in (`unauthenticated`)"),
    403: problemResponse(
      "The organization is suspended (`organization_suspended`)",
    ),
    404: problemResponse(NOT_FOUND),
  },
});

export function organizationHandler(deps: {
  getOrganization: GetOrganization;
}): RouteHandler<typeof organizationRoute, ApiEnv> {
  return async (c) => {
    const { orgId } = c.req.valid("param");
    const view = await deps.getOrganization(
      identityOf(c).userId,
      parseOrgId(orgId),
    );
    return c.json(
      {
        orgId: view.organization.id,
        name: view.organization.name,
        role: view.role,
        venues: view.venues.map((venue) => ({
          venueId: venue.id,
          slug: venue.slug,
          name: venue.name,
        })),
      },
      200,
    );
  };
}

export const VenueDetail = z
  .object({
    venueId: z.uuid(),
    slug: z.string(),
    name: LocalizedText,
    timezone: IanaTimeZone,
    defaultLocale: Locale,
    enabledLocales: z.array(Locale),
    businessDayStart: WallClockTime,
  })
  .openapi("VenueDetail");

export const venueRoute = defineRoute("tenant", {
  method: "get",
  path: "/orgs/{orgId}/venues/{venueId}",
  summary: "One venue in the caller's scope",
  description:
    "The venue's name and settings that staff screens need. `businessDayStart` is a wall-clock time in `timezone`. Permission `venue.read`.",
  middleware: [requireAuth] as const,
  request: { params: VenueParams },
  responses: {
    200: {
      description: "The venue",
      content: { "application/json": { schema: VenueDetail } },
    },
    400: problemResponse("A malformed ID (`validation_failed`)"),
    401: problemResponse("Not signed in (`unauthenticated`)"),
    403: problemResponse(
      "The organization is suspended (`organization_suspended`)",
    ),
    404: problemResponse(NOT_FOUND),
  },
});

export function venueHandler(deps: {
  getVenue: GetVenue;
}): RouteHandler<typeof venueRoute, ApiEnv> {
  return async (c) => {
    const { orgId, venueId } = c.req.valid("param");
    const venue = await deps.getVenue(
      identityOf(c).userId,
      parseOrgId(orgId),
      parseVenueId(venueId),
    );
    return c.json(
      {
        venueId: venue.id,
        slug: venue.slug,
        name: venue.name,
        timezone: venue.settings.timezone,
        defaultLocale: venue.settings.defaultLocale,
        enabledLocales: [...venue.settings.enabledLocales],
        businessDayStart: venue.settings.businessDayStart,
      },
      200,
    );
  };
}
