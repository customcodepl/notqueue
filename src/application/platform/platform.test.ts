import { beforeEach, describe, expect, it, vi } from "vitest";

import { NotFoundError } from "../authz/errors";
import { parseInvitationId } from "@/core/invitations/invitation";
import { parseOrgId } from "@/core/tenancy/ids";

import { InvitationPendingError } from "../invitations/errors";
import type { AuthAdmin } from "../ports/auth-admin";
import type { InvitationEmail } from "../ports/invitation-mailer";
import { createTenant, type CreateTenantInput } from "./create-tenant";
import {
  InvalidTenantError,
  NotAPlatformAdminError,
  VenueSlugTakenError,
} from "./errors";
import {
  inviteOrganizationAdmin,
  resendOrganizationInvitation,
  revokeOrganizationInvitation,
} from "./organization-invitations";
import {
  addVenue,
  getOrganizationDetails,
  listOrganizations,
  setVenueStatus,
  updateOrganization,
} from "./organizations";
import {
  fakePlatform,
  memberId,
  operatorId,
  type FakePlatform,
} from "./testing";

const INVITE_URL = "https://app.test/invite";
const unknownOrg = parseOrgId("ffffffff-ffff-4fff-8fff-ffffffffffff");

let fake: FakePlatform;
let sent: InvitationEmail[];
let send: ReturnType<typeof vi.fn<(email: InvitationEmail) => Promise<void>>>;
let deps: Parameters<typeof createTenant>[0];

beforeEach(() => {
  fake = fakePlatform();
  sent = [];
  send = vi.fn((email: InvitationEmail) => {
    sent.push(email);
    return Promise.resolve();
  });
  const admin: AuthAdmin = {
    findUserIdByEmail: () => Promise.resolve(null),
    createConfirmedUser: () => Promise.reject(new Error("unexpected")),
  };
  deps = {
    platform: fake.platform,
    admin,
    mailer: { send },
    randomBytes: (size) => new Uint8Array(size).fill(7),
  };
});

const tenantInput: CreateTenantInput = {
  name: "  Bistro sp. z o.o. ",
  venue: {
    name: " Bistro Rynek ",
    slug: "bistro-rynek",
    timezone: "Europe/Warsaw",
    defaultLocale: "pl",
  },
  admin: { email: " Ola@Example.com ", locale: "en" },
  inviteUrl: INVITE_URL,
};

const actions = () => fake.state.audit.map((entry) => entry.record.action);
const eventTypes = () => fake.state.events.map((event) => event.type);

describe("createTenant", () => {
  it("creates the organization, its venue and the admin's invitation, and sends it", async () => {
    const created = await createTenant(deps)(operatorId, tenantInput);

    const org = fake.state.organizations.find((o) => o.id === created.orgId);
    expect(org).toMatchObject({ name: "Bistro sp. z o.o.", status: "active" });
    const venue = fake.state.venues.find((v) => v.id === created.venueId);
    expect(venue).toMatchObject({
      orgId: created.orgId,
      slug: "bistro-rynek",
      name: { pl: "Bistro Rynek" },
      settings: { timezone: "Europe/Warsaw", defaultLocale: "pl" },
    });
    expect(created.invitation).toMatchObject({
      email: "ola@example.com",
      role: "admin",
      venueScope: "all",
    });
    expect(fake.state.invitations[0]).toMatchObject({
      orgId: created.orgId,
      invitedBy: operatorId,
    });
    expect(sent).toEqual([
      expect.objectContaining({
        to: "ola@example.com",
        locale: "en",
        organizationName: "Bistro sp. z o.o.",
        role: "admin",
        link: expect.stringMatching(
          new RegExp(`^${INVITE_URL}#o=${created.orgId}&t=`),
        ),
      }),
    ]);
    expect(actions()).toEqual([
      "platform.organization.created",
      "platform.venue.created",
      "staff.invitation.created",
    ]);
    expect(fake.state.audit.map((entry) => entry.record.orgId)).toEqual([
      created.orgId,
      created.orgId,
      created.orgId,
    ]);
    expect(fake.state.audit.every((e) => e.actor.kind === "operator")).toBe(
      true,
    );
    expect(eventTypes()).toEqual([
      "tenancy.organization.created",
      "tenancy.venue.created",
      "staff.invitation.created",
    ]);
  });

  it("keeps names and addresses out of audit and event payloads", async () => {
    await createTenant(deps)(operatorId, tenantInput);
    const payloads = JSON.stringify([
      fake.state.audit.map((entry) => entry.record),
      fake.state.events,
    ]);
    expect(payloads).not.toMatch(/Bistro|ola@example\.com/i);
  });

  it("reports every invalid field at once and creates nothing", async () => {
    const error = await createTenant(deps)(operatorId, {
      name: " ",
      venue: {
        name: "",
        slug: "Bad Slug",
        timezone: "+01:00",
        defaultLocale: "pl",
      },
      admin: { email: "not-an-address", locale: "pl" },
      inviteUrl: INVITE_URL,
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InvalidTenantError);
    expect((error as InvalidTenantError).errors).toEqual([
      { field: "name", problem: "blank" },
      { field: "venue.name", problem: "blank" },
      { field: "venue.slug", problem: "invalid_slug" },
      { field: "venue.timezone", problem: "invalid_time_zone" },
      { field: "admin.email", problem: "invalid_email" },
    ]);
    expect(fake.platform.run).not.toHaveBeenCalled();
  });

  it("refuses a slug another organization uses, leaving nothing", async () => {
    fake.addOrganization();
    const before = structuredClone(fake.state.organizations);
    await expect(
      createTenant(deps)(operatorId, {
        ...tenantInput,
        venue: { ...tenantInput.venue, slug: fake.state.venues[0]!.slug },
      }),
    ).rejects.toThrow(VenueSlugTakenError);
    expect(fake.state.organizations).toEqual(before);
    expect(sent).toEqual([]);
  });

  it("rolls everything back when the email can't be sent", async () => {
    send.mockRejectedValueOnce(new Error("smtp down"));
    await expect(createTenant(deps)(operatorId, tenantInput)).rejects.toThrow(
      "smtp down",
    );
    expect(fake.state.organizations).toEqual([]);
    expect(fake.state.venues).toEqual([]);
    expect(fake.state.invitations).toEqual([]);
    expect(fake.state.audit).toEqual([]);
    expect(fake.state.events).toEqual([]);
  });

  it("is refused to a user who isn't a platform admin", async () => {
    await expect(createTenant(deps)(memberId, tenantInput)).rejects.toThrow(
      NotAPlatformAdminError,
    );
    expect(fake.state.organizations).toEqual([]);
  });
});

describe("listOrganizations and getOrganizationDetails", () => {
  it("list every organization with counts, audited as one platform-wide read", async () => {
    const { orgId } = fake.addOrganization("Zeta");
    fake.addOrganization("Alfa");
    const list = await listOrganizations(deps)(operatorId);
    expect(list.map((org) => org.name)).toEqual(["Alfa", "Zeta"]);
    expect(list.find((org) => org.id === orgId)).toMatchObject({
      venueCount: 1,
      memberCount: 1,
    });
    expect(fake.state.audit.map((e) => e.record)).toEqual([
      {
        orgId: null,
        action: "platform.organization.listed",
        target: { type: "organization" },
      },
    ]);
  });

  it("show one organization with venues, members and pending invitations, audited as a view", async () => {
    const { orgId, venueId } = fake.addOrganization();
    await inviteOrganizationAdmin(deps)(operatorId, orgId, {
      email: "new@example.com",
      locale: "pl",
      inviteUrl: INVITE_URL,
    });
    const details = await getOrganizationDetails(deps)(operatorId, orgId);
    expect(details).toMatchObject({
      organization: { id: orgId, retentionDays: 30 },
      memberCount: 1,
      now: fake.now,
    });
    expect(details.venues.map((v) => v.id)).toEqual([venueId]);
    expect(details.invitations.map((i) => i.email)).toEqual([
      "new@example.com",
    ]);
    expect(fake.state.audit.at(-1)?.record).toEqual({
      orgId,
      action: "platform.organization.viewed",
      target: { type: "organization", id: orgId },
    });
  });

  it("answer not found for an unknown organization", async () => {
    await expect(
      getOrganizationDetails(deps)(operatorId, unknownOrg),
    ).rejects.toThrow(NotFoundError);
  });
});

describe("updateOrganization", () => {
  it("suspends and reactivates, each audited with an outbox event", async () => {
    const { orgId } = fake.addOrganization();
    const update = updateOrganization(deps);
    expect(
      (await update(operatorId, orgId, { status: "suspended" })).status,
    ).toBe("suspended");
    expect((await update(operatorId, orgId, { status: "active" })).status).toBe(
      "active",
    );
    expect(actions()).toEqual([
      "platform.organization.suspended",
      "platform.organization.reactivated",
    ]);
    expect(eventTypes()).toEqual([
      "tenancy.organization.suspended",
      "tenancy.organization.reactivated",
    ]);
  });

  it("changes nothing when the status is already set, and records a view", async () => {
    const { orgId } = fake.addOrganization();
    await updateOrganization(deps)(operatorId, orgId, { status: "active" });
    expect(actions()).toEqual(["platform.organization.viewed"]);
    expect(fake.state.events).toEqual([]);
  });

  it("sets retention days with from and to in the audit payload", async () => {
    const { orgId } = fake.addOrganization();
    const updated = await updateOrganization(deps)(operatorId, orgId, {
      retentionDays: 90,
    });
    expect(updated.retentionDays).toBe(90);
    expect(fake.state.audit[0]?.record).toEqual({
      orgId,
      action: "platform.organization.retention_changed",
      target: { type: "organization", id: orgId },
      payload: { from: 30, to: 90 },
    });
    expect(fake.state.events[0]).toMatchObject({
      type: "tenancy.organization.retention_changed",
      payload: { from: 30, to: 90 },
    });
  });

  it("applies a status and retention days together", async () => {
    const { orgId } = fake.addOrganization();
    const updated = await updateOrganization(deps)(operatorId, orgId, {
      status: "suspended",
      retentionDays: 7,
    });
    expect(updated).toMatchObject({ status: "suspended", retentionDays: 7 });
    expect(actions()).toEqual([
      "platform.organization.suspended",
      "platform.organization.retention_changed",
    ]);
  });

  it.each([0, 366, 2.5])("refuses %s retention days", async (days) => {
    const { orgId } = fake.addOrganization();
    const error = await updateOrganization(deps)(operatorId, orgId, {
      retentionDays: days,
    }).catch((e: unknown) => e);
    expect((error as InvalidTenantError).errors).toEqual([
      { field: "retentionDays", problem: "out_of_range" },
    ]);
  });

  it("answers not found for an unknown organization", async () => {
    await expect(
      updateOrganization(deps)(operatorId, unknownOrg, { status: "suspended" }),
    ).rejects.toThrow(NotFoundError);
  });
});

describe("addVenue and setVenueStatus", () => {
  const venueInput = {
    name: "Ogród",
    slug: "bistro-ogrod",
    timezone: "Europe/Warsaw",
    defaultLocale: "en" as const,
  };

  it("adds a venue to an organization", async () => {
    const { orgId } = fake.addOrganization();
    const venue = await addVenue(deps)(operatorId, orgId, venueInput);
    expect(venue).toMatchObject({
      orgId,
      slug: "bistro-ogrod",
      name: { en: "Ogród" },
      status: "active",
    });
    expect(actions()).toEqual(["platform.venue.created"]);
    expect(eventTypes()).toEqual(["tenancy.venue.created"]);
  });

  it("refuses a taken slug, invalid fields and an unknown organization", async () => {
    const { orgId } = fake.addOrganization();
    const add = addVenue(deps);
    await expect(
      add(operatorId, orgId, {
        ...venueInput,
        slug: fake.state.venues[0]!.slug,
      }),
    ).rejects.toThrow(VenueSlugTakenError);
    // The body is the venue itself, so the fields carry no `venue.` prefix.
    await expect(
      add(operatorId, orgId, { ...venueInput, timezone: "CET" }),
    ).rejects.toMatchObject({
      errors: [{ field: "timezone", problem: "invalid_time_zone" }],
    });
    await expect(add(operatorId, unknownOrg, venueInput)).rejects.toThrow(
      NotFoundError,
    );
  });

  it("suspends and reactivates a venue, and records a view when nothing changes", async () => {
    const { orgId, venueId } = fake.addOrganization();
    const set = setVenueStatus(deps);
    expect((await set(operatorId, orgId, venueId, "suspended")).status).toBe(
      "suspended",
    );
    await set(operatorId, orgId, venueId, "suspended");
    expect((await set(operatorId, orgId, venueId, "active")).status).toBe(
      "active",
    );
    expect(actions()).toEqual([
      "platform.venue.suspended",
      "platform.venue.viewed",
      "platform.venue.reactivated",
    ]);
    expect(eventTypes()).toEqual([
      "tenancy.venue.suspended",
      "tenancy.venue.reactivated",
    ]);
  });

  it("answers not found for another organization's venue", async () => {
    const { venueId } = fake.addOrganization();
    const { orgId: other } = fake.addOrganization();
    await expect(
      setVenueStatus(deps)(operatorId, other, venueId, "suspended"),
    ).rejects.toThrow(NotFoundError);
  });
});

describe("the operator's invitations", () => {
  it("invite an admin of every venue, resend and revoke, audited in the organization", async () => {
    const { orgId } = fake.addOrganization();
    const invitation = await inviteOrganizationAdmin(deps)(operatorId, orgId, {
      email: "boss@example.com",
      locale: "pl",
      inviteUrl: INVITE_URL,
    });
    expect(invitation).toMatchObject({ role: "admin", venueScope: "all" });
    await resendOrganizationInvitation(deps)(
      operatorId,
      orgId,
      invitation.invitationId,
      INVITE_URL,
    );
    await revokeOrganizationInvitation(deps)(
      operatorId,
      orgId,
      invitation.invitationId,
    );
    expect(sent).toHaveLength(2);
    expect(actions()).toEqual([
      "staff.invitation.created",
      "staff.invitation.resent",
      "staff.invitation.revoked",
    ]);
    expect(
      fake.state.audit.every(
        (e) => e.record.orgId === orgId && e.actor.kind === "operator",
      ),
    ).toBe(true);
  });

  it("follow the shared rules: one pending invitation per address", async () => {
    const { orgId } = fake.addOrganization();
    const invite = inviteOrganizationAdmin(deps);
    const input = {
      email: "boss@example.com",
      locale: "pl" as const,
      inviteUrl: INVITE_URL,
    };
    await invite(operatorId, orgId, input);
    await expect(invite(operatorId, orgId, input)).rejects.toThrow(
      InvitationPendingError,
    );
  });

  it("answer not found for an unknown organization or another organization's invitation", async () => {
    const { orgId } = fake.addOrganization();
    const { orgId: other } = fake.addOrganization();
    const invitation = await inviteOrganizationAdmin(deps)(operatorId, orgId, {
      email: "boss@example.com",
      locale: "pl",
      inviteUrl: INVITE_URL,
    });
    await expect(
      inviteOrganizationAdmin(deps)(operatorId, unknownOrg, {
        email: "x@example.com",
        locale: "pl",
        inviteUrl: INVITE_URL,
      }),
    ).rejects.toThrow(NotFoundError);
    await expect(
      revokeOrganizationInvitation(deps)(
        operatorId,
        other,
        invitation.invitationId,
      ),
    ).rejects.toThrow("Invitation not found");
    await expect(
      revokeOrganizationInvitation(deps)(
        operatorId,
        orgId,
        parseInvitationId("dddddddd-0000-4000-8000-000000000001"),
      ),
    ).rejects.toThrow("Invitation not found");
  });
});
