import type { UserId } from "@/core/auth/identity";
import type { Role } from "@/core/authz/role";
import { inScope } from "@/core/authz/venue-scope";
import type { OrgId } from "@/core/tenancy/ids";
import type { Organization, Venue } from "@/core/tenancy/venue";

import { NotFoundError } from "../authz/errors";
import { requirePermission } from "../authz/require-permission";
import type { TenantUnitOfWork } from "../ports/tenant-unit-of-work";

export interface OrganizationView {
  readonly organization: Organization;
  /** The caller's role in it. */
  readonly role: Role;
  /** Only the venues in the caller's scope, ordered by slug. */
  readonly venues: readonly Venue[];
}

export type GetOrganization = (
  userId: UserId,
  orgId: OrgId,
) => Promise<OrganizationView>;

/** One organization as a member sees it (`org.read`, ADR-0032). */
export function getOrganization(deps: {
  tenants: TenantUnitOfWork;
}): GetOrganization {
  return (userId, orgId) =>
    deps.tenants.runAs(userId, orgId, async (ctx) => {
      requirePermission(ctx.actor, "org.read");
      const organization = await ctx.organization.get();
      if (!organization) throw new NotFoundError();
      const venues = inScope(
        ctx.actor.venueScope,
        await ctx.venues.list(),
        (venue) => venue.id,
      );
      return { organization, role: ctx.actor.role, venues };
    });
}
