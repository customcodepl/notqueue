import type { UserId } from "@/core/auth/identity";
import type { OrgId, VenueId } from "@/core/tenancy/ids";
import type { Venue } from "@/core/tenancy/venue";

import { NotFoundError } from "../authz/errors";
import { requirePermission } from "../authz/require-permission";
import type { TenantUnitOfWork } from "../ports/tenant-unit-of-work";

export type GetVenue = (
  userId: UserId,
  orgId: OrgId,
  venueId: VenueId,
) => Promise<Venue>;

/**
 * One venue in the caller's scope (`venue.read`, ADR-0032). A venue outside
 * the scope, of another organization or unknown is NotFoundError alike.
 */
export function getVenue(deps: { tenants: TenantUnitOfWork }): GetVenue {
  return (userId, orgId, venueId) =>
    deps.tenants.runAs(userId, orgId, async (ctx) => {
      requirePermission(ctx.actor, "venue.read", venueId);
      const venue = await ctx.venues.get(venueId);
      if (!venue) throw new NotFoundError();
      return venue;
    });
}
