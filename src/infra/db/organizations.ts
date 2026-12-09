import { asc, eq } from "drizzle-orm";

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

/** The tenant transaction's venues; RLS hides other organizations' (ADR-0005). */
export function drizzleVenueRepository(tx: Tx): VenueRepository {
  return {
    list: async () => {
      const rows = await tx.select().from(venues).orderBy(asc(venues.slug));
      return rows.map(toVenue);
    },
    get: async (venueId) => {
      const [row] = await tx
        .select()
        .from(venues)
        .where(eq(venues.id, venueId));
      return row ? toVenue(row) : null;
    },
  };
}
