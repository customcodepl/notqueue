import { and, asc, eq } from "drizzle-orm";

import type {
  OrganizationRepository,
  VenueRepository,
} from "@/application/ports/tenant-unit-of-work";
import { parseOrgId, type OrgId } from "@/core/tenancy/ids";

import { organizations, venues } from "./schema";
import type { Tx } from "./transaction";
import { toVenue } from "./venue-mapper";

/** The tenant transaction's organization (ADR-0022). */
export function drizzleOrganizationRepository(
  tx: Tx,
  orgId: OrgId,
): OrganizationRepository {
  return {
    get: async () => {
      const [row] = await tx
        .select()
        .from(organizations)
        .where(eq(organizations.id, orgId));
      return row
        ? { id: parseOrgId(row.id), name: row.name, status: row.status }
        : null;
    },
  };
}

/**
 * `orgId`'s venues. In a tenant transaction RLS hides other organizations'
 * as well (ADR-0005); the platform scope relies on the explicit filter.
 */
export function drizzleVenueRepository(tx: Tx, orgId: OrgId): VenueRepository {
  return {
    list: async () => {
      const rows = await tx
        .select()
        .from(venues)
        .where(eq(venues.orgId, orgId))
        .orderBy(asc(venues.slug));
      return rows.map(toVenue);
    },
    get: async (venueId) => {
      const [row] = await tx
        .select()
        .from(venues)
        .where(and(eq(venues.orgId, orgId), eq(venues.id, venueId)));
      return row ? toVenue(row) : null;
    },
  };
}
