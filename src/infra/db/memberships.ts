import { and, eq } from "drizzle-orm";

import type { UserId } from "@/core/auth/identity";
import type { Actor } from "@/core/authz/authorize";
import { isRole } from "@/core/authz/role";
import {
  ALL_VENUES,
  isScopeAllowed,
  selectedVenues,
} from "@/core/authz/venue-scope";
import { parseVenueId, type OrgId } from "@/core/tenancy/ids";

import { memberships, membershipVenues } from "./schema";
import type { Tx } from "./transaction";

/**
 * The actor behind `userId`'s active membership in `orgId`, or null
 * (ADR-0032). Runs in the caller's tenant transaction, so RLS limits it to
 * `orgId` as well.
 */
export async function findActor(
  tx: Tx,
  userId: UserId,
  orgId: OrgId,
): Promise<Actor | null> {
  const rows = await tx
    .select({
      role: memberships.role,
      venueScope: memberships.venueScope,
      venueId: membershipVenues.venueId,
    })
    .from(memberships)
    .leftJoin(
      membershipVenues,
      eq(membershipVenues.membershipId, memberships.id),
    )
    .where(
      and(
        eq(memberships.orgId, orgId),
        eq(memberships.userId, userId),
        eq(memberships.status, "active"),
      ),
    );
  const first = rows[0];
  if (!first) return null;
  if (!isRole(first.role)) throw new Error("Unknown membership role");

  const venueScope =
    first.venueScope === "all"
      ? ALL_VENUES
      : selectedVenues(
          rows.flatMap((row) =>
            row.venueId === null ? [] : [parseVenueId(row.venueId)],
          ),
        );
  // The database checks it too (memberships_admin_all_venues).
  if (!isScopeAllowed(first.role, venueScope)) {
    throw new Error("Membership scope not allowed for its role");
  }
  return { userId, orgId, role: first.role, venueScope };
}
