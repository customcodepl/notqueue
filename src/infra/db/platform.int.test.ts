import { randomUUID } from "node:crypto";

import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTenant } from "@/application/platform/create-tenant";
import { VenueSlugTakenError } from "@/application/platform/errors";
import {
  setVenueStatus,
  updateOrganization,
} from "@/application/platform/organizations";
import type { PlatformAuditRecord } from "@/core/audit/audit-entry";
import type { InvitationEmail } from "@/application/ports/invitation-mailer";
import { parseUserId, type UserId } from "@/core/auth/identity";
import { parseInvitationId } from "@/core/invitations/invitation";
import { parseOrgId, parseVenueId } from "@/core/tenancy/ids";

import { createDb } from "./client";
import {
  drizzlePlatformOrganizationRepository,
  drizzlePlatformVenueRepository,
  platformInvitationScope,
} from "./platform";
import {
  auditEvents,
  invitations,
  organizations,
  outboxEvents,
  venues,
} from "./schema";
import {
  asPlatform,
  insertAuthUser,
  inRollback,
  makePlatformAdmin,
  purgeAuditEvents,
  seedTwoTenants,
  testDatabaseUrl,
} from "./testing";
import { withTransaction } from "./transaction";
import { drizzlePlatformUnitOfWork } from "./unit-of-work";

// The platform repositories and the per-organization invitation scope on the
// real database (ADR-0022), and the operator use cases through the real
// platform unit of work, with a fake mailer and auth admin.

const { db, pool } = createDb(testDatabaseUrl(), 2);
afterAll(() => pool.end());

describe("the platform repositories", () => {
  it("list every organization with its venue and active member counts", async () => {
    await inRollback(db, async (tx) => {
      const { a, b } = await seedTwoTenants(tx);
      await tx.execute(
        sql`update app.memberships set status = 'disabled' where user_id = ${b.staffUserId}`,
      );
      const list = await asPlatform(tx, (sp) =>
        drizzlePlatformOrganizationRepository(sp).list(),
      );
      const counts = (orgId: string) => {
        const org = list.find((row) => row.id === orgId);
        return org && { venues: org.venueCount, members: org.memberCount };
      };
      expect(counts(a.orgId)).toEqual({ venues: 2, members: 2 });
      expect(counts(b.orgId)).toEqual({ venues: 2, members: 1 });
    });
  });

  it("read one organization with its retention days, and only its venues", async () => {
    await inRollback(db, async (tx) => {
      const { a, b } = await seedTwoTenants(tx);
      const orgId = parseOrgId(a.orgId);
      await asPlatform(tx, async (sp) => {
        const orgs = drizzlePlatformOrganizationRepository(sp);
        const venueRepo = drizzlePlatformVenueRepository(sp);
        expect(await orgs.get(orgId, { lock: true })).toMatchObject({
          id: orgId,
          name: "Tenant a",
          status: "active",
          retentionDays: 30,
        });
        expect(await orgs.memberCount(orgId)).toBe(2);
        expect((await venueRepo.list(orgId)).map((v) => v.id).sort()).toEqual(
          [a.venueId, a.secondVenueId].sort(),
        );
        expect(await venueRepo.get(orgId, parseVenueId(b.venueId))).toBeNull();
        const [venue] = await venueRepo.list(orgId);
        expect(await venueRepo.slugTaken(venue!.slug)).toBe(true);
        expect(await venueRepo.slugTaken("nobody-has-this")).toBe(false);
      });
    });
  });

  it("create organizations and venues and change their status and retention", async () => {
    await inRollback(db, async (tx) => {
      await asPlatform(tx, async (sp) => {
        const orgs = drizzlePlatformOrganizationRepository(sp);
        const venueRepo = drizzlePlatformVenueRepository(sp);
        const orgId = await orgs.create("Nowa");
        const slug = `new-${randomUUID().slice(0, 8)}`;
        const venueId = await venueRepo.create({
          orgId,
          slug,
          name: { en: "New" },
          timezone: "America/New_York",
          defaultLocale: "en",
        });
        await orgs.setStatus(orgId, "suspended");
        await orgs.setRetentionDays(orgId, 90 as never);
        await venueRepo.setStatus(orgId, venueId, "suspended");
        expect(await orgs.get(orgId)).toMatchObject({
          status: "suspended",
          retentionDays: 90,
        });
        expect(await venueRepo.get(orgId, venueId)).toMatchObject({
          slug,
          status: "suspended",
          settings: { timezone: "America/New_York", defaultLocale: "en" },
        });
      });
    });
  });

  it("turn a taken slug into VenueSlugTakenError", async () => {
    await inRollback(db, async (tx) => {
      const { a } = await seedTwoTenants(tx);
      const [taken] = await tx
        .select({ slug: venues.slug })
        .from(venues)
        .where(eq(venues.orgId, a.orgId));
      const attempt = asPlatform(tx, (sp) =>
        drizzlePlatformVenueRepository(sp).create({
          orgId: parseOrgId(a.orgId),
          slug: taken!.slug,
          name: { pl: "Kopia" },
          timezone: "Europe/Warsaw",
          defaultLocale: "pl",
        }),
      );
      await expect(attempt).rejects.toThrow(VenueSlugTakenError);
    });
  });
});

describe("the per-organization invitation scope", () => {
  it("neither reads nor writes another organization's invitations, venues or members", async () => {
    await inRollback(db, async (tx) => {
      const { a, b } = await seedTwoTenants(tx);
      const recorded: PlatformAuditRecord[] = [];
      await asPlatform(tx, async (sp) => {
        const scope = platformInvitationScope(sp, parseOrgId(b.orgId), {
          record: (record) => {
            recorded.push(record);
            return Promise.resolve();
          },
        });
        expect(
          await scope.invitations.get(parseInvitationId(a.invitationId)),
        ).toBeNull();
        expect(
          (await scope.invitations.listPending()).map((i) => i.id),
        ).toEqual([b.invitationId]);
        expect(await scope.venues.get(parseVenueId(a.venueId))).toBeNull();
        expect(
          await scope.memberships.findByUser(parseUserId(a.adminUserId)),
        ).toBeNull();
        expect((await scope.organization.get())?.id).toBe(b.orgId);

        // Revoking A's invitation through B's scope touches nothing.
        await scope.invitations.markRevoked(parseInvitationId(a.invitationId));
        await scope.audit.record({
          action: "staff.invitation.revoked",
          target: { type: "invitation", id: a.invitationId },
        });
      });
      const [stillPending] = await tx
        .select({ status: invitations.status })
        .from(invitations)
        .where(eq(invitations.id, a.invitationId));
      expect(stillPending?.status).toBe("pending");
      expect(recorded.map((record) => record.orgId)).toEqual([b.orgId]);
    });
  });
});

describe("the operator use cases on the database", () => {
  let operator: UserId;
  const createdOrgIds: string[] = [];

  beforeAll(async () => {
    operator = parseUserId(
      await withTransaction(db, (tx) => insertAuthUser(tx, "operator")),
    );
    await makePlatformAdmin(db, operator);
  });

  afterAll(async () => {
    await purgeAuditEvents(db, {
      orgIds: createdOrgIds,
      actorUserIds: [operator],
    });
    if (createdOrgIds.length > 0) {
      await db
        .delete(invitations)
        .where(inArray(invitations.orgId, createdOrgIds));
      await db
        .delete(outboxEvents)
        .where(inArray(outboxEvents.orgId, createdOrgIds));
      await db.delete(venues).where(inArray(venues.orgId, createdOrgIds));
      await db
        .delete(organizations)
        .where(inArray(organizations.id, createdOrgIds));
    }
    // Cascades to app.platform_admins.
    await db.execute(sql`delete from auth.users where id = ${operator}`);
  });

  function deps(sent: InvitationEmail[] = []) {
    return {
      platform: drizzlePlatformUnitOfWork(() => db),
      admin: {
        findUserIdByEmail: () => Promise.resolve(null),
        createConfirmedUser: () => Promise.reject(new Error("unexpected")),
      },
      mailer: {
        send: (email: InvitationEmail) => {
          sent.push(email);
          return Promise.resolve();
        },
      },
      randomBytes: (size: number) =>
        new Uint8Array(Buffer.from(randomUUID().repeat(2)).subarray(0, size)),
    };
  }

  const input = (slug: string) => ({
    name: "Bistro Integracja",
    venue: {
      name: "Rynek",
      slug,
      timezone: "Europe/Warsaw",
      defaultLocale: "pl" as const,
    },
    admin: { email: `admin-${slug}@example.com`, locale: "pl" as const },
    inviteUrl: "https://app.test/invite",
  });

  it("create a tenant with its audit entries and outbox events, all in its organization", async () => {
    const sent: InvitationEmail[] = [];
    const slug = `int-${randomUUID().slice(0, 8)}`;
    const created = await createTenant(deps(sent))(operator, input(slug));
    createdOrgIds.push(created.orgId);

    const entries = await db
      .select({
        orgId: auditEvents.orgId,
        actorKind: auditEvents.actorKind,
        actorUserId: auditEvents.actorUserId,
        action: auditEvents.action,
      })
      .from(auditEvents)
      .where(eq(auditEvents.orgId, created.orgId))
      .orderBy(auditEvents.id);
    expect(entries).toEqual(
      [
        "platform.organization.created",
        "platform.venue.created",
        "staff.invitation.created",
      ].map((action) => ({
        orgId: created.orgId,
        actorKind: "operator",
        actorUserId: operator,
        action,
      })),
    );
    const events = await db
      .select({ type: outboxEvents.type })
      .from(outboxEvents)
      .where(eq(outboxEvents.orgId, created.orgId))
      .orderBy(outboxEvents.id);
    expect(events.map((event) => event.type)).toEqual([
      "tenancy.organization.created",
      "tenancy.venue.created",
      "staff.invitation.created",
    ]);
    const [invitation] = await db
      .select({ role: invitations.role, invitedBy: invitations.invitedBy })
      .from(invitations)
      .where(eq(invitations.orgId, created.orgId));
    expect(invitation).toEqual({ role: "admin", invitedBy: operator });
    expect(sent).toHaveLength(1);
  });

  it("leave nothing behind when the slug is taken", async () => {
    const slug = `int-${randomUUID().slice(0, 8)}`;
    const first = await createTenant(deps())(operator, input(slug));
    createdOrgIds.push(first.orgId);
    // A name of its own: other test files create organizations at the same
    // time, so counting every organization would race with them.
    const name = `Second ${slug}`;
    await expect(
      createTenant(deps())(operator, { ...input(slug), name }),
    ).rejects.toThrow(VenueSlugTakenError);
    const left = await db
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.name, name));
    expect(left).toEqual([]);
  });

  it("suspend an organization and a venue, and change retention days", async () => {
    const slug = `int-${randomUUID().slice(0, 8)}`;
    const { orgId, venueId } = await createTenant(deps())(
      operator,
      input(slug),
    );
    createdOrgIds.push(orgId);
    const updated = await updateOrganization(deps())(operator, orgId, {
      status: "suspended",
      retentionDays: 14,
    });
    expect(updated).toMatchObject({ status: "suspended", retentionDays: 14 });
    const venue = await setVenueStatus(deps())(
      operator,
      orgId,
      venueId,
      "suspended",
    );
    expect(venue.status).toBe("suspended");
    const [entry] = await db
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.orgId, orgId),
          eq(auditEvents.action, "platform.organization.retention_changed"),
        ),
      );
    expect(entry?.payload).toEqual({ from: 30, to: 14 });
  });
});
