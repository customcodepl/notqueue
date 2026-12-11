import { and, asc, eq, sql } from "drizzle-orm";

import { VenueSlugTakenError } from "@/application/platform/errors";
import type { PlatformAuditLog } from "@/application/ports/audit-log";
import type { InvitationScope } from "@/application/ports/invitation-scope";
import type { Locale } from "@/core/i18n/locale";
import type { LocalizedText } from "@/core/i18n/localized-text";
import {
  parseOrgId,
  parseVenueId,
  type OrgId,
  type VenueId,
} from "@/core/tenancy/ids";
import { isRetentionDays, type RetentionDays } from "@/core/tenancy/retention";
import {
  DEFAULT_VENUE_SETTINGS,
  type RecordStatus,
} from "@/core/tenancy/venue";

import { drizzleInvitationRepository } from "./invitations";
import { drizzleMembershipWriter } from "./memberships";
import {
  drizzleOrganizationRepository,
  drizzleVenueRepository,
} from "./organizations";
import { drizzleEventOutbox } from "./outbox";
import { memberships, organizations, venues } from "./schema";
import { pgErrorCode } from "./pg-errors";
import type { Tx } from "./transaction";
import { toVenue, toVenueRow } from "./venue-mapper";

// The platform transaction's repositories (ADR-0022). `app_platform` sees
// every tenant (`using (true)`), so every query that is about one
// organization filters by it explicitly. Only unit-of-work.ts may import the
// platform port (dependency-cruiser); it checks these against it.

const UNIQUE_VIOLATION = "23505";

function toOrganization(row: typeof organizations.$inferSelect) {
  if (!isRetentionDays(row.retentionDays)) {
    throw new Error("Retention days out of range");
  }
  return {
    id: parseOrgId(row.id),
    name: row.name,
    status: row.status,
    retentionDays: row.retentionDays,
    createdAt: row.createdAt,
  };
}

export function drizzlePlatformOrganizationRepository(tx: Tx) {
  return {
    async list() {
      const rows = await tx
        .select({
          id: organizations.id,
          name: organizations.name,
          status: organizations.status,
          createdAt: organizations.createdAt,
          // Qualified by hand: drizzle renders a bare "id" inside the
          // subquery, which would bind to the subquery's own table.
          venueCount: sql<number>`(select count(*)::int from app.venues v
                                   where v.org_id = "organizations"."id")`,
          memberCount: sql<number>`(select count(*)::int from app.memberships m
                                    where m.org_id = "organizations"."id"
                                      and m.status = 'active')`,
        })
        .from(organizations)
        .orderBy(asc(organizations.name), asc(organizations.id));
      return rows.map((row) => ({ ...row, id: parseOrgId(row.id) }));
    },

    async get(orgId: OrgId, options: { lock?: boolean } = {}) {
      const query = tx
        .select()
        .from(organizations)
        .where(eq(organizations.id, orgId));
      const [row] = await (options.lock ? query.for("update") : query);
      return row ? toOrganization(row) : null;
    },

    async memberCount(orgId: OrgId) {
      const [row] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(memberships)
        .where(
          and(eq(memberships.orgId, orgId), eq(memberships.status, "active")),
        );
      return row!.count;
    },

    async create(name: string) {
      const [row] = await tx
        .insert(organizations)
        .values({ name })
        .returning({ id: organizations.id });
      return parseOrgId(row!.id);
    },

    async setStatus(orgId: OrgId, status: RecordStatus) {
      await tx
        .update(organizations)
        .set({ status })
        .where(eq(organizations.id, orgId));
    },

    async setRetentionDays(orgId: OrgId, days: RetentionDays) {
      await tx
        .update(organizations)
        .set({ retentionDays: days })
        .where(eq(organizations.id, orgId));
    },
  };
}

export function drizzlePlatformVenueRepository(tx: Tx) {
  return {
    async list(orgId: OrgId) {
      const rows = await tx
        .select()
        .from(venues)
        .where(eq(venues.orgId, orgId))
        .orderBy(asc(venues.slug));
      return rows.map(toVenue);
    },

    async get(
      orgId: OrgId,
      venueId: VenueId,
      options: { lock?: boolean } = {},
    ) {
      const query = tx
        .select()
        .from(venues)
        .where(and(eq(venues.orgId, orgId), eq(venues.id, venueId)));
      const [row] = await (options.lock ? query.for("update") : query);
      return row ? toVenue(row) : null;
    },

    async slugTaken(slug: string) {
      const [row] = await tx
        .select({ id: venues.id })
        .from(venues)
        .where(eq(venues.slug, slug))
        .limit(1);
      return row !== undefined;
    },

    async create({
      orgId,
      slug,
      name,
      timezone,
      defaultLocale,
    }: {
      orgId: OrgId;
      slug: string;
      name: LocalizedText;
      timezone: string;
      defaultLocale: Locale;
    }) {
      try {
        const [row] = await tx
          .insert(venues)
          .values(
            toVenueRow({
              orgId,
              slug,
              name,
              settings: { ...DEFAULT_VENUE_SETTINGS, timezone, defaultLocale },
            }),
          )
          .returning({ id: venues.id });
        return parseVenueId(row!.id);
      } catch (error) {
        // Another transaction took the slug after `slugTaken` (the
        // transaction is aborted either way).
        if (pgErrorCode(error) === UNIQUE_VIOLATION) {
          throw new VenueSlugTakenError();
        }
        throw error;
      }
    },

    async setStatus(orgId: OrgId, venueId: VenueId, status: RecordStatus) {
      await tx
        .update(venues)
        .set({ status })
        .where(and(eq(venues.orgId, orgId), eq(venues.id, venueId)));
    },
  };
}

/**
 * One organization's invitations in a platform transaction
 * (F-PLATFORM-CONSOLE decision 5). Every repository filters by `orgId`, and
 * `audit` records entries in `orgId` by the transaction's actor.
 */
export function platformInvitationScope(
  tx: Tx,
  orgId: OrgId,
  audit: PlatformAuditLog,
): InvitationScope {
  return {
    organization: drizzleOrganizationRepository(tx, orgId),
    venues: drizzleVenueRepository(tx, orgId),
    invitations: drizzleInvitationRepository(tx, orgId),
    memberships: drizzleMembershipWriter(tx, orgId),
    outbox: drizzleEventOutbox(tx),
    audit: { record: (record) => audit.record({ ...record, orgId }) },
  };
}
