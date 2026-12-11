import type { UserId } from "@/core/auth/identity";
import { parseOrgId } from "@/core/tenancy/ids";
import { DEFAULT_VENUE_SETTINGS } from "@/core/tenancy/venue";

import type { Db } from "./client";
import {
  memberships,
  membershipVenues,
  organizations,
  platformAdmins,
  venues,
} from "./schema";
import type { Tx } from "./transaction";
import { toVenueRow } from "./venue-mapper";

// The local demo tenant with two venues (F-TENANT-CORE decision 6), used by `pnpm db:seed`
// and the E2E setup. Inserted as the owner; every function is idempotent.
// No `import.meta` here, so Playwright can load it (unlike seed.ts).

export const DEMO_ORG_ID = parseOrgId("00000000-0000-4000-8000-000000000001");
export const DEMO_VENUE_ID = "00000000-0000-4000-8000-000000000101";
/** A second venue, outside the venue staff member's scope (F-AUTH-RBAC). */
export const DEMO_SECOND_VENUE_ID = "00000000-0000-4000-8000-000000000102";

const DEMO_VENUES = [
  {
    id: DEMO_VENUE_ID,
    slug: "demo-bistro",
    name: { pl: "Demo Bistro", en: "Demo Bistro" },
  },
  {
    id: DEMO_SECOND_VENUE_ID,
    slug: "demo-bistro-ogrod",
    name: { pl: "Demo Bistro Ogród", en: "Demo Bistro Garden" },
  },
];

/** Inserts the demo organization and its venues; a second run changes nothing. */
export async function seedDemo(executor: Db | Tx): Promise<void> {
  await executor
    .insert(organizations)
    .values({ id: DEMO_ORG_ID, name: "Demo Bistro sp. z o.o." })
    .onConflictDoNothing();
  await executor
    .insert(venues)
    .values(
      DEMO_VENUES.map(({ id, slug, name }) => ({
        id,
        ...toVenueRow({
          orgId: DEMO_ORG_ID,
          slug,
          name,
          settings: { ...DEFAULT_VENUE_SETTINGS, timezone: "Europe/Warsaw" },
        }),
      })),
    )
    .onConflictDoNothing();
}

/**
 * Makes `adminUserId` the demo organization's admin and `venueStaffUserId`
 * staff scoped to the demo venue (ADR-0032). A second run restores both, e.g.
 * after a test disabled one.
 */
export async function seedDemoMemberships(
  executor: Db | Tx,
  staff: { adminUserId: UserId; venueStaffUserId: UserId },
): Promise<void> {
  await executor
    .insert(memberships)
    .values({ orgId: DEMO_ORG_ID, userId: staff.adminUserId, role: "admin" })
    .onConflictDoUpdate({
      target: [memberships.orgId, memberships.userId],
      set: { role: "admin", venueScope: "all", status: "active" },
    });
  const [venueStaff] = await executor
    .insert(memberships)
    .values({
      orgId: DEMO_ORG_ID,
      userId: staff.venueStaffUserId,
      role: "staff",
      venueScope: "selected",
    })
    .onConflictDoUpdate({
      target: [memberships.orgId, memberships.userId],
      set: { role: "staff", venueScope: "selected", status: "active" },
    })
    .returning({ id: memberships.id });
  await executor
    .insert(membershipVenues)
    .values({
      orgId: DEMO_ORG_ID,
      membershipId: venueStaff!.id,
      venueId: DEMO_VENUE_ID,
    })
    .onConflictDoNothing();
}

/** Makes `operatorUserId` a platform admin (ADR-0039); a second run changes nothing. */
export async function seedDemoOperator(
  executor: Db | Tx,
  operatorUserId: UserId,
): Promise<void> {
  await executor
    .insert(platformAdmins)
    .values({ userId: operatorUserId })
    .onConflictDoNothing();
}
