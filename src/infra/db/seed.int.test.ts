import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { parseUserId } from "@/core/auth/identity";

import {
  DEMO_ORG_ID,
  DEMO_VENUE_ID,
  seedDemo,
  seedDemoMemberships,
  seedDemoOperator,
} from "./demo-tenant";
import { memberships, organizations, venues } from "./schema";
import { asUser, createTestDb, insertAuthUser, inRollback } from "./testing";

const { db, close } = createTestDb();
afterAll(close);

describe("seedDemo", () => {
  it("inserts one organization with two venues, and nothing more on a second run", async () => {
    await inRollback(db, async (tx) => {
      await seedDemo(tx);
      await seedDemo(tx);
      const orgs = await tx
        .select()
        .from(organizations)
        .where(eq(organizations.id, DEMO_ORG_ID));
      const demoVenues = await tx
        .select()
        .from(venues)
        .where(eq(venues.orgId, DEMO_ORG_ID));
      expect(orgs).toHaveLength(1);
      expect(demoVenues.map((venue) => venue.slug).sort()).toEqual([
        "demo-bistro",
        "demo-bistro-ogrod",
      ]);
    });
  });
});

describe("seedDemoMemberships", () => {
  it("makes an admin and a venue-scoped staff member, and restores them on a second run", async () => {
    await inRollback(db, async (tx) => {
      await seedDemo(tx);
      const staff = {
        adminUserId: parseUserId(await insertAuthUser(tx, "demo-admin")),
        venueStaffUserId: parseUserId(await insertAuthUser(tx, "demo-staff")),
      };
      await seedDemoMemberships(tx, staff);
      await tx.execute(
        sql`update app.memberships set status = 'disabled'
            where org_id = ${DEMO_ORG_ID}
              and user_id in (${staff.adminUserId}, ${staff.venueStaffUserId})`,
      );
      await seedDemoMemberships(tx, staff);

      const rows = await tx
        .select({
          userId: memberships.userId,
          role: memberships.role,
          venueScope: memberships.venueScope,
          status: memberships.status,
        })
        .from(memberships)
        .where(
          and(
            eq(memberships.orgId, DEMO_ORG_ID),
            inArray(memberships.userId, [
              staff.adminUserId,
              staff.venueStaffUserId,
            ]),
          ),
        );
      expect(rows).toHaveLength(2);
      expect(rows).toContainEqual({
        userId: staff.adminUserId,
        role: "admin",
        venueScope: "all",
        status: "active",
      });
      expect(rows).toContainEqual({
        userId: staff.venueStaffUserId,
        role: "staff",
        venueScope: "selected",
        status: "active",
      });
      const scoped = await asUser(tx, staff.venueStaffUserId, async (sp) => {
        const { rows: visible } = await sp.execute<{ id: string }>(
          sql`select id::text as id from app.venues`,
        );
        return visible.map((venue) => venue.id);
      });
      expect(scoped).toEqual([DEMO_VENUE_ID]);
    });
  });
});

describe("seedDemoOperator", () => {
  it("makes a platform admin who is a member of no organization, once", async () => {
    await inRollback(db, async (tx) => {
      const operatorUserId = parseUserId(
        await insertAuthUser(tx, "demo-operator"),
      );
      await seedDemoOperator(tx, operatorUserId);
      await seedDemoOperator(tx, operatorUserId);
      const { rows } = await tx.execute<{
        admins: number;
        memberships: number;
      }>(
        sql`select
              (select count(*)::int from app.platform_admins
                where user_id = ${operatorUserId}) as admins,
              (select count(*)::int from app.memberships
                where user_id = ${operatorUserId}) as memberships`,
      );
      expect(rows).toEqual([{ admins: 1, memberships: 0 }]);
    });
  });
});
