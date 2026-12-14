import { randomBytes } from "node:crypto";

import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { InvitationPendingError } from "@/application/invitations/errors";
import { ALL_VENUES } from "@/core/authz/venue-scope";
import { parseOrgId } from "@/core/tenancy/ids";

import { drizzleInvitationRepository } from "./invitations";
import {
  asTenant,
  createTestDb,
  INSUFFICIENT_PRIVILEGE,
  insertAuthUser,
  inRollback,
  pgErrorCode,
  seedTwoTenants,
} from "./testing";
import type { Tx } from "./transaction";

// Invitations (ADR-0036): the constraints of the table and what `app_tenant`
// may do with its own organization's rows. Tenant isolation of both tables
// comes from the registry (isolation.int.test.ts).

const { db, close } = createTestDb();
afterAll(close);

const UNIQUE_VIOLATION = "23505";
const CHECK_VIOLATION = "23514";

async function errorCode(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
  } catch (error) {
    return pgErrorCode(error) ?? "unknown";
  }
  return "none";
}

function insertInvitation(
  sp: Tx,
  orgId: string,
  overrides: Partial<{ email: string; role: string; scope: string }> = {},
) {
  const {
    email = "ola@example.com",
    role = "staff",
    scope = "all",
  } = overrides;
  return sp.execute<{ id: string; expires_in: string }>(
    sql`insert into app.invitations (org_id, email, role, venue_scope, locale, token_hash)
        values (${orgId}, ${email}, ${role}::app.member_role, ${scope}::app.venue_scope,
                'pl', ${randomBytes(32)})
        returning id, (expires_at - created_at)::text as expires_in`,
  );
}

describe("invitations as app_tenant", () => {
  it("creates an invitation that expires 7 days later", async () => {
    await inRollback(db, async (tx) => {
      const { a } = await seedTwoTenants(tx);
      const { rows } = await asTenant(tx, a.orgId, (sp) =>
        insertInvitation(sp, a.orgId),
      );
      expect(rows[0]!.expires_in).toBe("7 days");
    });
  });

  it("keeps one pending invitation per address and organization", async () => {
    await inRollback(db, async (tx) => {
      const { a, b } = await seedTwoTenants(tx);
      // `asTenant` always rolls back, so each case runs in one call.
      const second = await asTenant(tx, a.orgId, async (sp) => {
        await insertInvitation(sp, a.orgId);
        return errorCode(() => insertInvitation(sp, a.orgId));
      });
      expect(second).toBe(UNIQUE_VIOLATION);
      // Another organization may invite the same address (A's is kept here,
      // inserted by the owner).
      await insertInvitation(tx, a.orgId);
      await asTenant(tx, b.orgId, (sp) => insertInvitation(sp, b.orgId));
      // Once the first is revoked, the address can be invited again.
      await asTenant(tx, a.orgId, async (sp) => {
        await sp.execute(
          sql`update app.invitations set status = 'revoked', revoked_at = now()
              where email = 'ola@example.com'`,
        );
        await insertInvitation(sp, a.orgId);
      });
    });
  });

  it.each([
    ["an address that isn't normalized", { email: " Ola@example.com" }],
    ["an admin with selected venues", { role: "admin", scope: "selected" }],
  ])("refuses %s", async (_, overrides) => {
    await inRollback(db, async (tx) => {
      const { a } = await seedTwoTenants(tx);
      expect(
        await asTenant(tx, a.orgId, (sp) =>
          errorCode(() => insertInvitation(sp, a.orgId, overrides)),
        ),
      ).toBe(CHECK_VIOLATION);
    });
  });

  it("needs the time of acceptance or revocation with the status", async () => {
    await inRollback(db, async (tx) => {
      const { a } = await seedTwoTenants(tx);
      const code = await asTenant(tx, a.orgId, (sp) =>
        errorCode(() =>
          sp.execute(
            sql`update app.invitations set status = 'accepted'
                where id = ${a.invitationId}`,
          ),
        ),
      );
      expect(code).toBe(CHECK_VIOLATION);
    });
  });

  it("answers a second pending invitation for an address as InvitationPendingError, and may take the lock", async () => {
    await inRollback(db, async (tx) => {
      const { a } = await seedTwoTenants(tx);
      const result = await asTenant(tx, a.orgId, async (sp) => {
        const repo = drizzleInvitationRepository(sp, parseOrgId(a.orgId));
        await repo.lockOpenInvitations();
        const input = {
          terms: {
            email: "twice@example.com",
            role: "staff" as const,
            venueScope: ALL_VENUES,
            locale: "pl" as const,
          },
          tokenHash: randomBytes(32),
          invitedBy: null,
        };
        await repo.create(input);
        return repo
          .create({ ...input, tokenHash: randomBytes(32) })
          .catch((error: unknown) => error);
      });
      expect(result).toBeInstanceOf(InvitationPendingError);
    });
  });

  it("may not delete invitations", async () => {
    await inRollback(db, async (tx) => {
      const { a } = await seedTwoTenants(tx);
      const code = await asTenant(tx, a.orgId, (sp) =>
        errorCode(() =>
          sp.execute(
            sql`delete from app.invitations where id = ${a.invitationId}`,
          ),
        ),
      );
      expect(code).toBe(INSUFFICIENT_PRIVILEGE);
    });
  });
});

describe("memberships as app_tenant", () => {
  it("adds a member with selected venues to its own organization", async () => {
    await inRollback(db, async (tx) => {
      const { a } = await seedTwoTenants(tx);
      const userId = await insertAuthUser(tx, "invitee");
      const venues = await asTenant(tx, a.orgId, async (sp) => {
        const { rows } = await sp.execute<{ id: string }>(
          sql`insert into app.memberships (org_id, user_id, role, venue_scope)
              values (${a.orgId}, ${userId}, 'staff', 'selected') returning id`,
        );
        await sp.execute(
          sql`insert into app.membership_venues (org_id, membership_id, venue_id)
              values (${a.orgId}, ${rows[0]!.id}, ${a.venueId})`,
        );
        const seen = await sp.execute<{ venue_id: string }>(
          sql`select venue_id::text from app.membership_venues
              where membership_id = ${rows[0]!.id}`,
        );
        return seen.rows.map((row) => row.venue_id);
      });
      expect(venues).toEqual([a.venueId]);
    });
  });

  it("may still not change or delete memberships", async () => {
    await inRollback(db, async (tx) => {
      const { a } = await seedTwoTenants(tx);
      for (const statement of [
        sql`update app.memberships set role = 'admin' where org_id = ${a.orgId}`,
        sql`delete from app.memberships where org_id = ${a.orgId}`,
      ]) {
        const code = await asTenant(tx, a.orgId, (sp) =>
          errorCode(() => sp.execute(statement)),
        );
        expect(code).toBe(INSUFFICIENT_PRIVILEGE);
      }
    });
  });
});
