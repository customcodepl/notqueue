import { randomBytes, randomUUID } from "node:crypto";

import { inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTenant } from "@/application/platform/create-tenant";
import { parseUserId, type UserId } from "@/core/auth/identity";
import { parseInvitationLinkFragment } from "@/core/invitations/token";
import { waitForEmail } from "@/infra/auth/mailpit";
import { createDb } from "@/infra/db/client";
import {
  invitations,
  organizations,
  outboxEvents,
  venues,
} from "@/infra/db/schema";
import {
  insertAuthUser,
  makePlatformAdmin,
  purgeAuditEvents,
  testDatabaseUrl,
} from "@/infra/db/testing";
import { withTransaction } from "@/infra/db/transaction";
import { drizzlePlatformUnitOfWork } from "@/infra/db/unit-of-work";

import { invitationMailer } from "./email";

// "Create tenant" end to end (F-PLATFORM-CONSOLE): the real platform unit of
// work and the app's SMTP mailer, delivering to the local stack's Mailpit.

const { db, pool } = createDb(testDatabaseUrl(), 1);
let operator: UserId;
const orgIds: string[] = [];

beforeAll(async () => {
  operator = parseUserId(
    await withTransaction(db, (tx) => insertAuthUser(tx, "operator")),
  );
  await makePlatformAdmin(db, operator);
});

afterAll(async () => {
  await purgeAuditEvents(db, { orgIds, actorUserIds: [operator] });
  if (orgIds.length > 0) {
    await db.delete(invitations).where(inArray(invitations.orgId, orgIds));
    await db.delete(outboxEvents).where(inArray(outboxEvents.orgId, orgIds));
    await db.delete(venues).where(inArray(venues.orgId, orgIds));
    await db.delete(organizations).where(inArray(organizations.id, orgIds));
  }
  await db.execute(sql`delete from auth.users where id = ${operator}`);
  await pool.end();
});

describe("createTenant with the SMTP mailer", () => {
  it("emails the first admin a link to the new organization", async () => {
    const suffix = randomUUID().slice(0, 8);
    const email = `first-admin-${suffix}@test.local`;
    const since = Date.now() - 1000;
    const created = await createTenant({
      platform: drizzlePlatformUnitOfWork(() => db),
      admin: {
        findUserIdByEmail: () => Promise.resolve(null),
        createConfirmedUser: () => Promise.reject(new Error("unexpected")),
      },
      mailer: invitationMailer,
      randomBytes: (size) => new Uint8Array(randomBytes(size)),
    })(operator, {
      name: `Mailpit Bistro ${suffix}`,
      venue: {
        name: "Rynek",
        slug: `mail-${suffix}`,
        timezone: "Europe/Warsaw",
        defaultLocale: "pl",
      },
      admin: { email, locale: "pl" },
      inviteUrl: "https://app.test/invite",
    });
    orgIds.push(created.orgId);

    const { html } = await waitForEmail(
      email,
      `Mailpit Bistro ${suffix}`,
      since,
    );
    const href = html.match(/href="(https:\/\/app\.test\/invite#[^"]+)"/)?.[1];
    expect(href).toBeDefined();
    const fragment = parseInvitationLinkFragment(
      new URL(href!.replaceAll("&amp;", "&")).hash.slice(1),
    );
    expect(fragment?.orgId).toBe(created.orgId);
  });
});
