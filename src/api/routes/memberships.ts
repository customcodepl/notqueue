import { type RouteHandler, z } from "@hono/zod-openapi";

import type { ListMyMemberships } from "@/application/authz/list-my-memberships";
import { ROLES } from "@/core/authz/role";

import { defineRoute } from "../access";
import type { ApiEnv } from "../context";
import { identityOf, requireAuth } from "../middleware/authenticate";
import { LocalizedText } from "../schemas/locale";
import { problemResponse } from "../schemas/problem";

export const MemberRole = z.enum(ROLES).openapi("MemberRole", {
  description:
    "`admin`: everything in every venue. `staff`: queue work in the venues in scope.",
});

export const MyMemberships = z
  .object({
    memberships: z.array(
      z.object({
        orgId: z.uuid(),
        orgName: z.string(),
        orgStatus: z.enum(["active", "suspended"]).openapi({
          description:
            "`suspended`: the organization's tenant requests answer 403 `organization_suspended` until the operator reactivates it.",
        }),
        role: MemberRole,
        venues: z.array(z.object({ venueId: z.uuid(), name: LocalizedText })),
      }),
    ),
  })
  .openapi("MyMemberships");

export const myMembershipsRoute = defineRoute("user", {
  method: "get",
  path: "/me/memberships",
  summary: "The signed-in user's organizations",
  description:
    "Active memberships, ordered by organization name, each with the organization's status and the venues the user can access (ordered by slug). Needs a session cookie or a Bearer token.",
  middleware: [requireAuth] as const,
  responses: {
    200: {
      description: "The user's memberships; empty without any",
      content: { "application/json": { schema: MyMemberships } },
    },
    401: problemResponse("Not signed in (`unauthenticated`)"),
  },
});

export function myMembershipsHandler(deps: {
  listMyMemberships: ListMyMemberships;
}): RouteHandler<typeof myMembershipsRoute, ApiEnv> {
  return async (c) => {
    const memberships = await deps.listMyMemberships(identityOf(c).userId);
    return c.json(
      {
        memberships: memberships.map((membership) => ({
          orgId: membership.orgId,
          orgName: membership.orgName,
          orgStatus: membership.orgStatus,
          role: membership.role,
          venues: membership.venues.map((venue) => ({
            venueId: venue.venueId,
            name: venue.name,
          })),
        })),
      },
      200,
    );
  };
}
