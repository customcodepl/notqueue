import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { parseOrgId, parseVenueId } from "@/core/tenancy/ids";

import { drizzleMembershipRepository } from "./memberships";
import {
  drizzleOrganizationRepository,
  drizzleVenueRepository,
} from "./organizations";
import {
  asTenant,
  asUser,
  createTestDb,
  INSUFFICIENT_PRIVILEGE,
  insertAuthUser,
  inRollback,
  pgErrorCode,
  seedTwoTenants,
} from "./testing";
import type { Tx } from "./transaction";

// Memberships (ADR-0032): what a signed-in user reads through `app_user`,
// and the constraints that keep roles and venue scopes consistent. Tenant
// isolation of both tables comes from the registry (isolation.int.test.ts).

const { db, close } = createTestDb();
afterAll(close);

async function ids(sp: Tx, query: ReturnType<typeof sql>): Promise<string[]> {
  const { rows } = await sp.execute<{ id: string }>(query);
  return rows.map((row) => row.id).sort();
}

const visible = (sp: Tx) => ({
  memberships: () =>
    ids(sp, sql`select org_id::text as id from app.memberships`),
  organizations: () =>
    ids(sp, sql`select id::text as id from app.organizations`),
  venues: () => ids(sp, sql`select id::text as id from app.venues`),
  membershipVenues: () =>
    ids(sp, sql`select venue_id::text as id from app.membership_venues`),
});

describe("a user's own memberships through app_user", () => {
  it("shows an admin their organization and every venue in it", async () => {
    await inRollback(db, async (tx) => {
      const { a } = await seedTwoTenants(tx);
      await asUser(tx, a.adminUserId, async (sp) => {
        const see = visible(sp);
        expect(await see.memberships()).toEqual([a.orgId]);
        expect(await see.organizations()).toEqual([a.orgId]);
        expect(await see.venues()).toEqual([a.venueId, a.secondVenueId].sort());
        expect(await see.membershipVenues()).toEqual([]);
      });
    });
  });

  it("shows a scoped staff member only the venues in scope", async () => {
    await inRollback(db, async (tx) => {
      const { a } = await seedTwoTenants(tx);
      await asUser(tx, a.staffUserId, async (sp) => {
        const see = visible(sp);
        expect(await see.organizations()).toEqual([a.orgId]);
        expect(await see.venues()).toEqual([a.venueId]);
        expect(await see.membershipVenues()).toEqual([a.venueId]);
      });
    });
  });

  it("shows a member of two organizations both, and nothing of a third", async () => {
    await inRollback(db, async (tx) => {
      const { a, b } = await seedTwoTenants(tx);
      const { b: c } = await seedTwoTenants(tx);
      await tx.execute(
        sql`insert into app.memberships (org_id, user_id, role)
            values (${b.orgId}, ${a.adminUserId}, 'staff')`,
      );
      const seen = await asUser(tx, a.adminUserId, (sp) =>
        visible(sp).organizations(),
      );
      expect(seen).toEqual([a.orgId, b.orgId].sort());
      expect(seen).not.toContain(c.orgId);
    });
  });

  it("hides the organization and venues of a disabled membership", async () => {
    await inRollback(db, async (tx) => {
      const { a } = await seedTwoTenants(tx);
      await tx.execute(
        sql`update app.memberships set status = 'disabled' where user_id = ${a.adminUserId}`,
      );
      await asUser(tx, a.adminUserId, async (sp) => {
        const see = visible(sp);
        expect(await see.memberships()).toEqual([a.orgId]);
        expect(await see.organizations()).toEqual([]);
        expect(await see.venues()).toEqual([]);
      });
    });
  });

  it("shows nothing to a user without memberships or without context", async () => {
    await inRollback(db, async (tx) => {
      await seedTwoTenants(tx);
      const outsider = await insertAuthUser(tx, "outsider");
      for (const userId of [outsider, null]) {
        await asUser(tx, userId, async (sp) => {
          const see = visible(sp);
          expect(await see.memberships()).toEqual([]);
          expect(await see.organizations()).toEqual([]);
          expect(await see.venues()).toEqual([]);
          expect(await see.membershipVenues()).toEqual([]);
        });
      }
    });
  });

  it("can't write memberships or widen a scope", async () => {
    await inRollback(db, async (tx) => {
      const { a } = await seedTwoTenants(tx);
      const writes = [
        sql`update app.memberships set role = 'admin', venue_scope = 'all'
            where user_id = ${a.staffUserId}`,
        sql`insert into app.membership_venues (org_id, membership_id, venue_id)
            values (${a.orgId}, ${a.staffMembershipId}, ${a.secondVenueId})`,
        sql`delete from app.memberships where user_id = ${a.staffUserId}`,
      ];
      for (const write of writes) {
        const code = await asUser(tx, a.staffUserId, (sp) =>
          sp.execute(write).then(
            () => "ok",
            (error: unknown) => pgErrorCode(error),
          ),
        );
        expect(code).toBe(INSUFFICIENT_PRIVILEGE);
      }
    });
  });
});

describe("membership constraints", () => {
  async function rejects(tx: Tx, query: ReturnType<typeof sql>) {
    const code = await tx
      .transaction(async (sp) => {
        await sp.execute(query);
        return "ok";
      })
      .catch((error: unknown) => pgErrorCode(error));
    expect(code).not.toBe("ok");
    return code;
  }

  it("rejects a venue of another tenant in a staff member's scope", async () => {
    await inRollback(db, async (tx) => {
      const { a, b } = await seedTwoTenants(tx);
      // Both ways to mix tenants fail on a composite foreign key.
      expect(
        await rejects(
          tx,
          sql`insert into app.membership_venues (org_id, membership_id, venue_id)
              values (${a.orgId}, ${a.staffMembershipId}, ${b.venueId})`,
        ),
      ).toBe("23503");
      expect(
        await rejects(
          tx,
          sql`insert into app.membership_venues (org_id, membership_id, venue_id)
              values (${b.orgId}, ${a.staffMembershipId}, ${b.venueId})`,
        ),
      ).toBe("23503");
    });
  });

  it("rejects an admin with selected venues", async () => {
    await inRollback(db, async (tx) => {
      const { a } = await seedTwoTenants(tx);
      expect(
        await rejects(
          tx,
          sql`update app.memberships set venue_scope = 'selected'
              where user_id = ${a.adminUserId}`,
        ),
      ).toBe("23514");
    });
  });

  it("allows one membership per user and organization", async () => {
    await inRollback(db, async (tx) => {
      const { a } = await seedTwoTenants(tx);
      expect(
        await rejects(
          tx,
          sql`insert into app.memberships (org_id, user_id, role)
              values (${a.orgId}, ${a.staffUserId}, 'admin')`,
        ),
      ).toBe("23505");
    });
  });

  it("sets updated_at on update and goes away with the auth user", async () => {
    await inRollback(db, async (tx) => {
      const { a } = await seedTwoTenants(tx);
      await tx.execute(
        sql`update app.memberships set updated_at = now() - interval '1 day'
            where user_id = ${a.staffUserId}`,
      );
      const { rows } = await tx.execute<{ fresh: boolean }>(
        sql`update app.memberships set status = 'disabled' where user_id = ${a.staffUserId}
            returning updated_at > now() - interval '1 minute' as fresh`,
      );
      expect(rows).toEqual([{ fresh: true }]);
      await tx.execute(sql`delete from auth.users where id = ${a.staffUserId}`);
      const left = await tx.execute(
        sql`select 1 from app.membership_venues where membership_id = ${a.staffMembershipId}`,
      );
      expect(left.rows).toHaveLength(0);
    });
  });
});

describe("drizzleMembershipRepository.listMine", () => {
  it("lists active memberships with the venues in scope", async () => {
    await inRollback(db, async (tx) => {
      const { a, b } = await seedTwoTenants(tx);
      // A's staff member also joins B as admin, then A's membership is
      // disabled: only B is listed, with both of its venues.
      await tx.execute(
        sql`insert into app.memberships (org_id, user_id, role)
            values (${b.orgId}, ${a.staffUserId}, 'admin')`,
      );
      const before = await asUser(tx, a.staffUserId, (sp) =>
        drizzleMembershipRepository(sp).listMine(),
      );
      expect(before).toEqual([
        {
          orgId: a.orgId,
          orgName: "Tenant a",
          orgStatus: "active",
          role: "staff",
          venues: [
            { venueId: a.venueId, name: { pl: "Lokal a1", en: "Venue a1" } },
          ],
        },
        {
          orgId: b.orgId,
          orgName: "Tenant b",
          orgStatus: "active",
          role: "admin",
          venues: [
            { venueId: b.venueId, name: { pl: "Lokal b1", en: "Venue b1" } },
            {
              venueId: b.secondVenueId,
              name: { pl: "Lokal b2", en: "Venue b2" },
            },
          ],
        },
      ]);

      await tx.execute(
        sql`update app.memberships set status = 'disabled'
            where user_id = ${a.staffUserId} and org_id = ${a.orgId}`,
      );
      const after = await asUser(tx, a.staffUserId, (sp) =>
        drizzleMembershipRepository(sp).listMine(),
      );
      expect(after.map((membership) => membership.orgId)).toEqual([b.orgId]);
    });
  });
});

describe("tenant repositories", () => {
  it("read the transaction's organization and its venues only", async () => {
    await inRollback(db, async (tx) => {
      const { a, b } = await seedTwoTenants(tx);
      const orgId = parseOrgId(a.orgId);
      await asTenant(tx, a.orgId, async (sp) => {
        expect(await drizzleOrganizationRepository(sp, orgId).get()).toEqual({
          id: orgId,
          name: "Tenant a",
          status: "active",
        });
        expect(
          await drizzleOrganizationRepository(sp, parseOrgId(b.orgId)).get(),
        ).toBeNull();
        const venues = drizzleVenueRepository(sp, orgId);
        expect((await venues.list()).map((venue) => venue.id)).toEqual([
          a.venueId,
          a.secondVenueId,
        ]);
        expect((await venues.get(parseVenueId(a.venueId)))?.slug).toMatch(
          /^tenant-a1-/,
        );
        expect(await venues.get(parseVenueId(b.venueId))).toBeNull();
      });
    });
  });
});
