import { and, asc, eq } from "drizzle-orm";

import type { MembershipWriter } from "@/application/ports/tenant-unit-of-work";
import type {
  MembershipRepository,
  MyMembership,
} from "@/application/ports/user-unit-of-work";

import type { UserId } from "@/core/auth/identity";
import type { Actor } from "@/core/authz/authorize";
import { isRole } from "@/core/authz/role";
import {
  ALL_VENUES,
  isScopeAllowed,
  selectedVenues,
} from "@/core/authz/venue-scope";
import { parseOrgId, parseVenueId, type OrgId } from "@/core/tenancy/ids";
import type { RecordStatus } from "@/core/tenancy/venue";

import { memberships, membershipVenues, organizations, venues } from "./schema";
import type { Tx } from "./transaction";

/**
 * The actor behind `userId`'s active membership in `orgId`, with the
 * organization's status (ADR-0041), or null (ADR-0032). Runs in the caller's
 * tenant transaction, so RLS limits it to `orgId` as well.
 */
export async function findActor(
  tx: Tx,
  userId: UserId,
  orgId: OrgId,
): Promise<{ actor: Actor; organizationStatus: RecordStatus } | null> {
  const rows = await tx
    .select({
      role: memberships.role,
      venueScope: memberships.venueScope,
      venueId: membershipVenues.venueId,
      organizationStatus: organizations.status,
    })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.orgId))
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
  return {
    actor: { userId, orgId, role: first.role, venueScope },
    organizationStatus: first.organizationStatus,
  };
}

/**
 * The user transaction's own memberships (ADR-0032). RLS shows `app_user` only
 * its memberships, and only the organizations and venues they cover, so the
 * venue query needs no scope filter of its own.
 */
export function drizzleMembershipRepository(tx: Tx): MembershipRepository {
  return {
    listMine: async () => {
      const rows = await tx
        .select({
          orgId: memberships.orgId,
          orgName: organizations.name,
          orgStatus: organizations.status,
          role: memberships.role,
        })
        .from(memberships)
        .innerJoin(organizations, eq(organizations.id, memberships.orgId))
        .where(eq(memberships.status, "active"))
        .orderBy(asc(organizations.name), asc(organizations.id));
      const venueRows = await tx
        .select({ id: venues.id, orgId: venues.orgId, name: venues.name })
        .from(venues)
        .orderBy(asc(venues.slug));
      return rows.map((row): MyMembership => {
        if (!isRole(row.role)) throw new Error("Unknown membership role");
        return {
          orgId: parseOrgId(row.orgId),
          orgName: row.orgName,
          orgStatus: row.orgStatus,
          role: row.role,
          venues: venueRows
            .filter((venue) => venue.orgId === row.orgId)
            .map((venue) => ({
              venueId: parseVenueId(venue.id),
              name: venue.name,
            })),
        };
      });
    },
  };
}

/**
 * The tenant transaction's memberships, as accepting an invitation needs
 * them (`app_tenant` may insert, never update or delete).
 */
export function drizzleMembershipWriter(
  tx: Tx,
  orgId: OrgId,
): MembershipWriter {
  return {
    async findByUser(userId) {
      const [row] = await tx
        .select({ id: memberships.id })
        .from(memberships)
        .where(
          and(eq(memberships.orgId, orgId), eq(memberships.userId, userId)),
        );
      return row ?? null;
    },

    async create({ userId, role, venueScope }) {
      if (!isScopeAllowed(role, venueScope)) {
        throw new Error("Membership scope not allowed for its role");
      }
      const [row] = await tx
        .insert(memberships)
        .values({ orgId, userId, role, venueScope: venueScope.kind })
        .returning({ id: memberships.id });
      if (venueScope.kind === "selected" && venueScope.venueIds.size > 0) {
        await tx.insert(membershipVenues).values(
          [...venueScope.venueIds].map((venueId) => ({
            orgId,
            membershipId: row!.id,
            venueId,
          })),
        );
      }
      return row!.id;
    },
  };
}
