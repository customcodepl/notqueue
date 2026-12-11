import { sql } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  NotAMemberError,
  OrganizationSuspendedError,
} from "@/application/authz/errors";
import { previewInvitation } from "@/application/invitations/accept-invitation";
import { parseUserId } from "@/core/auth/identity";
import {
  hashInvitationToken,
  invitationTokenFrom,
} from "@/core/invitations/token";
import { parseOrgId } from "@/core/tenancy/ids";

import { createDb } from "./client";
import {
  deleteSeededTenants,
  seedTwoTenants,
  testDatabaseUrl,
  type SeededTenant,
} from "./testing";
import { withTransaction } from "./transaction";
import { drizzleTenantUnitOfWork, drizzleUserUnitOfWork } from "./unit-of-work";

// What a suspended organization blocks (ADR-0041), through the real units
// of work. The seed is committed; each test starts with both active.

const { db, pool } = createDb(testDatabaseUrl(), 1);
const tenants = drizzleTenantUnitOfWork(() => db);
const users = drizzleUserUnitOfWork(() => db);
let a: SeededTenant;
let b: SeededTenant;

beforeAll(async () => {
  ({ a, b } = await withTransaction(db, seedTwoTenants));
});
afterAll(async () => {
  await deleteSeededTenants(db, [a, b]);
  await pool.end();
});
beforeEach(async () => {
  await db.execute(
    sql`update app.organizations set status = 'active' where id in (${a.orgId}, ${b.orgId})`,
  );
});

const suspend = (orgId: string) =>
  db.execute(
    sql`update app.organizations set status = 'suspended' where id = ${orgId}`,
  );

describe("runAs in a suspended organization", () => {
  it("refuses its members before the work runs, and lets them in again after reactivation", async () => {
    await suspend(a.orgId);
    const work = vi.fn(() => Promise.resolve("done"));
    for (const member of [a.adminUserId, a.staffUserId]) {
      await expect(
        tenants.runAs(parseUserId(member), parseOrgId(a.orgId), work),
      ).rejects.toThrow(OrganizationSuspendedError);
    }
    expect(work).not.toHaveBeenCalled();

    await db.execute(
      sql`update app.organizations set status = 'active' where id = ${a.orgId}`,
    );
    await expect(
      tenants.runAs(parseUserId(a.adminUserId), parseOrgId(a.orgId), work),
    ).resolves.toBe("done");
  });

  it("tells a non-member nothing: not a member, suspended or not", async () => {
    await suspend(a.orgId);
    await expect(
      tenants.runAs(parseUserId(b.adminUserId), parseOrgId(a.orgId), () =>
        Promise.resolve(1),
      ),
    ).rejects.toThrow(NotAMemberError);
  });

  it("leaves the other organization working", async () => {
    await suspend(a.orgId);
    await expect(
      tenants.runAs(parseUserId(b.adminUserId), parseOrgId(b.orgId), () =>
        Promise.resolve("b works"),
      ),
    ).resolves.toBe("b works");
  });
});

describe("the user's memberships", () => {
  it("show a suspended organization as suspended", async () => {
    await suspend(a.orgId);
    const mine = await users.run(parseUserId(a.adminUserId), (ctx) =>
      ctx.memberships.listMine(),
    );
    expect(mine.map((m) => [m.orgId, m.orgStatus])).toEqual([
      [a.orgId, "suspended"],
    ]);
  });
});

describe("an invitation to a suspended organization", () => {
  it("can't be previewed with a valid token", async () => {
    const token = invitationTokenFrom(new Uint8Array(32).fill(41));
    await db.execute(
      sql`update app.invitations set token_hash = ${Buffer.from(hashInvitationToken(token))}
          where id = ${a.invitationId}`,
    );
    const preview = previewInvitation({
      tenants,
      admin: {
        findUserIdByEmail: () => Promise.resolve(null),
        createConfirmedUser: () => Promise.reject(new Error("unexpected")),
      },
    });
    // The token is valid: the same preview works while A is active.
    await expect(preview(parseOrgId(a.orgId), token)).resolves.toMatchObject({
      organizationName: "Tenant a",
    });
    await suspend(a.orgId);
    await expect(preview(parseOrgId(a.orgId), token)).rejects.toThrow(
      OrganizationSuspendedError,
    );
  });
});
