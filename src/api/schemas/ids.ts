import { z } from "@hono/zod-openapi";

// Path parameters of tenant routes (ADR-0033). UUIDs only: a malformed ID is
// `validation_failed`, never a database error.

export const OrgIdParam = z.uuid().openapi({
  param: { name: "orgId", in: "path" },
  description: "The organization's ID.",
  example: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
});

export const VenueIdParam = z.uuid().openapi({
  param: { name: "venueId", in: "path" },
  description: "The venue's ID.",
  example: "9b2f6c1e-1d0a-4c8e-8f43-2a7d5e6b9c10",
});

export const OrgParams = z.object({ orgId: OrgIdParam });
export const VenueParams = z.object({
  orgId: OrgIdParam,
  venueId: VenueIdParam,
});
