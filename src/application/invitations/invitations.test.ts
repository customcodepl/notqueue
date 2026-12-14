import { describe, expect, it, vi } from "vitest";

import { parseUserId, type AuthIdentity } from "@/core/auth/identity";
import { ALL_VENUES, selectedVenues } from "@/core/authz/venue-scope";
import { parseInvitationId } from "@/core/invitations/invitation";
import {
  parseInvitationLinkFragment,
  type InvitationToken,
} from "@/core/invitations/token";
import type { OrgId } from "@/core/tenancy/ids";

import {
  ForbiddenError,
  NotAMemberError,
  OrganizationSuspendedError,
} from "../authz/errors";
import type { AuthAdmin } from "../ports/auth-admin";
import type { AuthSession } from "../ports/auth-provider";
import { EmailUnavailableError } from "../ports/email-sender";
import type { InvitationEmail } from "../ports/invitation-mailer";
import { acceptInvitation, previewInvitation } from "./accept-invitation";
import {
  AccountExistsError,
  AlreadyMemberError,
  InvalidInvitationError,
  InvitationClosedError,
  InvitationEmailMismatchError,
  InvitationExpiredError,
  InvitationLimitError,
  InvitationNotFoundError,
  InvitationPendingError,
  SignInRequiredError,
  WeakPasswordError,
} from "./errors";
import {
  createInvitation,
  listInvitations,
  resendInvitation,
  revokeInvitation,
} from "./manage-invitations";
import {
  adminId,
  DAY_MS,
  fakeTenants,
  orgId,
  otherOrgVenueId,
  staffId,
  venueId,
} from "./testing";
import type { InvitationView } from "./view";

const INVITE_URL = "https://app.example/invite";
const newUserId = parseUserId("33333333-3333-4333-8333-333333333333");

function setup(accounts: Record<string, string> = {}) {
  const fake = fakeTenants();
  fake.members.set(staffId, {
    id: "m-staff",
    role: "staff",
    scope: "selected",
  });
  const sent: InvitationEmail[] = [];
  const mailer = {
    send: vi.fn((email: InvitationEmail) => {
      sent.push(email);
      return Promise.resolve();
    }),
  };
  const known = new Map(Object.entries(accounts));
  const admin: AuthAdmin = {
    findUserIdByEmail: vi.fn((email: string) =>
      Promise.resolve(known.has(email) ? parseUserId(known.get(email)) : null),
    ),
    createConfirmedUser: vi.fn((email: string, password: string) => {
      if (password.length < 10) {
        return Promise.resolve({
          ok: false as const,
          reason: "weak_password" as const,
        });
      }
      known.set(email, newUserId);
      return Promise.resolve({ ok: true as const, userId: newUserId });
    }),
  };
  let bytes = 0;
  const deps = {
    tenants: fake.tenants,
    admin,
    mailer,
    randomBytes: (size: number) => new Uint8Array(size).fill(++bytes),
  };
  const session = { identity: { userId: newUserId } } as AuthSession;
  const signIn = vi.fn(() => Promise.resolve({ ok: true as const, session }));
  return {
    fake,
    sent,
    mailer,
    admin,
    signIn,
    session,
    create: createInvitation(deps),
    list: listInvitations(deps),
    resend: resendInvitation(deps),
    revoke: revokeInvitation(deps),
    preview: previewInvitation(deps),
    accept: acceptInvitation({ ...deps, signIn }),
  };
}

const staffTerms = {
  email: " Ola@Example.com ",
  role: "staff" as const,
  venueScope: selectedVenues([venueId]),
  locale: "pl" as const,
  inviteUrl: INVITE_URL,
};

/** The organization and token from the last email's link. */
function linkOf(email: InvitationEmail): {
  orgId: OrgId;
  token: InvitationToken;
} {
  const parsed = parseInvitationLinkFragment(new URL(email.link).hash);
  if (!parsed) throw new Error("No invitation in the link");
  return { orgId: parsed.orgId as OrgId, token: parsed.token };
}

function identity(email: string, userId = newUserId): AuthIdentity {
  return { userId, email, sessionId: "s" };
}

describe("createInvitation", () => {
  it("stores a hashed token, audits, writes an event and sends the link", async () => {
    const t = setup();
    const view = await t.create(adminId, orgId, staffTerms);

    expect(view).toMatchObject({
      email: "ola@example.com",
      role: "staff",
      venueScope: "selected",
      venueIds: [venueId],
      expired: false,
    });
    expect(view.expiresAt.getTime() - t.fake.now.getTime()).toBe(7 * DAY_MS);
    const [email] = t.sent;
    expect(email).toMatchObject({
      to: "ola@example.com",
      locale: "pl",
      organizationName: "Bistro Org",
      role: "staff",
    });
    const link = linkOf(email!);
    expect(email!.link.startsWith(`${INVITE_URL}#`)).toBe(true);
    expect(link.orgId).toBe(orgId);
    // Only the hash is stored.
    expect(JSON.stringify(t.fake.invitations)).not.toContain(link.token);
    expect(t.fake.audit).toEqual([
      {
        actor: adminId,
        record: {
          action: "staff.invitation.created",
          target: { type: "invitation", id: view.invitationId },
          payload: { role: "staff", venueScope: "selected", venueCount: 1 },
        },
      },
    ]);
    expect(t.fake.events.map((event) => event.type)).toEqual([
      "staff.invitation.created",
    ]);
    // No address in the audit log or the outbox.
    expect(JSON.stringify([t.fake.audit, t.fake.events])).not.toContain("ola@");
  });

  it("needs staff.manage", async () => {
    const t = setup();
    await expect(t.create(staffId, orgId, staffTerms)).rejects.toThrow(
      ForbiddenError,
    );
    await expect(t.create(newUserId, orgId, staffTerms)).rejects.toThrow(
      NotAMemberError,
    );
    expect(t.sent).toEqual([]);
    // The auth provider isn't asked about the address for someone who may
    // not invite.
    expect(t.admin.findUserIdByEmail).not.toHaveBeenCalled();
  });

  it.each([
    [{ email: "nope" }, "invalid_email"],
    [{ role: "admin" as const }, "scope_not_allowed"],
    [{ venueScope: selectedVenues([]) }, "no_venues"],
    [{ venueScope: selectedVenues([otherOrgVenueId]) }, "unknown_venue"],
  ])("refuses %j as %s", async (change, problem) => {
    const t = setup();
    await expect(
      t.create(adminId, orgId, { ...staffTerms, ...change }),
    ).rejects.toThrow(expect.objectContaining({ problem }));
    expect(t.fake.invitations).toEqual([]);
  });

  it("refuses a member of the organization", async () => {
    const t = setup({ "ola@example.com": staffId });
    await expect(t.create(adminId, orgId, staffTerms)).rejects.toThrow(
      AlreadyMemberError,
    );
  });

  it("invites an existing account that isn't a member", async () => {
    const t = setup({ "ola@example.com": newUserId });
    await t.create(adminId, orgId, staffTerms);
    expect(t.sent).toHaveLength(1);
  });

  it("refuses a second open invitation, but replaces an expired one", async () => {
    const t = setup();
    const first = await t.create(adminId, orgId, staffTerms);
    await expect(t.create(adminId, orgId, staffTerms)).rejects.toThrow(
      InvitationPendingError,
    );

    t.fake.now = new Date(first.expiresAt);
    const second = await t.create(adminId, orgId, staffTerms);
    expect(second.invitationId).not.toBe(first.invitationId);
    expect(t.fake.invitations.map((row) => row.status)).toEqual([
      "revoked",
      "pending",
    ]);
    expect(t.fake.audit.map((entry) => entry.record.action)).toEqual([
      "staff.invitation.created",
      "staff.invitation.revoked",
      "staff.invitation.created",
    ]);
  });

  it("stops at 50 open invitations", async () => {
    const t = setup();
    for (let i = 0; i < 50; i++) {
      await t.create(adminId, orgId, { ...staffTerms, email: `p${i}@x.pl` });
    }
    await expect(
      t.create(adminId, orgId, { ...staffTerms, email: "one-more@x.pl" }),
    ).rejects.toThrow(InvitationLimitError);
    // Every create took the invitation lock before checking.
    expect(t.fake.locks).toBe(51);
    expect(t.fake.unlockedChecks).toBe(0);
  });

  it("keeps nothing when the email can't be sent", async () => {
    const t = setup();
    t.mailer.send.mockRejectedValueOnce(new EmailUnavailableError());
    await expect(t.create(adminId, orgId, staffTerms)).rejects.toThrow(
      EmailUnavailableError,
    );
    expect(t.fake.invitations).toEqual([]);
    expect(t.fake.audit).toEqual([]);
  });
});

describe("listInvitations", () => {
  it("lists pending invitations and flags expired ones", async () => {
    const t = setup();
    const view = await t.create(adminId, orgId, staffTerms);
    t.fake.now = new Date(t.fake.now.getTime() + DAY_MS);
    await t.create(adminId, orgId, {
      ...staffTerms,
      email: "admin@x.pl",
      role: "admin",
      venueScope: ALL_VENUES,
    });
    t.fake.now = new Date(view.expiresAt);
    const { invitations, now } = await t.list(adminId, orgId);
    expect(now).toEqual(t.fake.now);
    expect(invitations.map((i) => [i.email, i.expired])).toEqual([
      ["ola@example.com", true],
      ["admin@x.pl", false],
    ]);
    await expect(t.list(staffId, orgId)).rejects.toThrow(ForbiddenError);
  });
});

describe("resendInvitation and revokeInvitation", () => {
  it("resends with a new token and 7 more days; the old link stops working", async () => {
    const t = setup();
    const view = await t.create(adminId, orgId, staffTerms);
    const oldLink = linkOf(t.sent[0]!);
    t.fake.now = new Date(view.expiresAt.getTime() + DAY_MS);

    const resent = await t.resend(
      adminId,
      orgId,
      view.invitationId,
      INVITE_URL,
    );
    expect(resent.expired).toBe(false);
    expect(resent.expiresAt.getTime() - t.fake.now.getTime()).toBe(7 * DAY_MS);
    const newLink = linkOf(t.sent[1]!);
    expect(newLink.token).not.toBe(oldLink.token);
    await expect(t.preview(orgId, oldLink.token)).rejects.toThrow(
      InvitationNotFoundError,
    );
    expect((await t.preview(orgId, newLink.token)).email).toBe(
      "ola@example.com",
    );
  });

  it("doesn't reopen an expired invitation past 50 open ones", async () => {
    const t = setup();
    const expired = await t.create(adminId, orgId, staffTerms);
    t.fake.now = new Date(expired.expiresAt);
    let open: InvitationView | undefined;
    for (let i = 0; i < 50; i++) {
      open = await t.create(adminId, orgId, {
        ...staffTerms,
        email: `p${i}@x.pl`,
      });
    }

    await expect(
      t.resend(adminId, orgId, expired.invitationId, INVITE_URL),
    ).rejects.toThrow(InvitationLimitError);
    // An open one is only renewed: the count doesn't change.
    await t.resend(adminId, orgId, open!.invitationId, INVITE_URL);
    // Resend checks the cap under the lock too.
    expect(t.fake.unlockedChecks).toBe(0);
  });

  it("revokes, after which nothing more can be done with it", async () => {
    const t = setup();
    const view = await t.create(adminId, orgId, staffTerms);
    await t.revoke(adminId, orgId, view.invitationId);
    expect(t.fake.audit.at(-1)!.record.action).toBe("staff.invitation.revoked");
    await expect(t.revoke(adminId, orgId, view.invitationId)).rejects.toThrow(
      InvitationClosedError,
    );
    await expect(
      t.resend(adminId, orgId, view.invitationId, INVITE_URL),
    ).rejects.toThrow(InvitationClosedError);
    await expect(t.preview(orgId, linkOf(t.sent[0]!).token)).rejects.toThrow(
      InvitationClosedError,
    );
  });

  it("finds no unknown invitation", async () => {
    const t = setup();
    const unknown = parseInvitationId("99999999-9999-4999-8999-999999999999");
    await expect(t.revoke(adminId, orgId, unknown)).rejects.toThrow(
      InvitationNotFoundError,
    );
  });
});

describe("previewInvitation", () => {
  it("shows the organization, role, venues and whether an account exists", async () => {
    const t = setup();
    await t.create(adminId, orgId, staffTerms);
    const { token } = linkOf(t.sent[0]!);
    expect(await t.preview(orgId, token)).toEqual({
      organizationName: "Bistro Org",
      role: "staff",
      venueNames: [{ pl: "Bistro" }],
      email: "ola@example.com",
      accountExists: false,
      expiresAt: t.fake.invitations[0]!.expiresAt,
      now: t.fake.now,
    });
  });

  it("is expired from the expiry instant on", async () => {
    const t = setup();
    const view = await t.create(adminId, orgId, staffTerms);
    t.fake.now = new Date(view.expiresAt);
    await expect(t.preview(orgId, linkOf(t.sent[0]!).token)).rejects.toThrow(
      InvitationExpiredError,
    );
  });

  it("is refused while the organization is suspended (ADR-0041)", async () => {
    const t = setup();
    await t.create(adminId, orgId, staffTerms);
    t.fake.orgStatus = "suspended";
    await expect(t.preview(orgId, linkOf(t.sent[0]!).token)).rejects.toThrow(
      OrganizationSuspendedError,
    );
  });

  it("says expired before suspended, and not found before either", async () => {
    const t = setup();
    const view = await t.create(adminId, orgId, staffTerms);
    t.fake.orgStatus = "suspended";
    const { token } = linkOf(t.sent[0]!);
    const otherOrg = "00000000-0000-4000-8000-00000000000b" as OrgId;
    await expect(t.preview(otherOrg, token)).rejects.toThrow(
      InvitationNotFoundError,
    );
    t.fake.now = new Date(view.expiresAt);
    await expect(t.preview(orgId, token)).rejects.toThrow(
      InvitationExpiredError,
    );
  });

  it("finds nothing under another organization's ID", async () => {
    const t = setup();
    await t.create(adminId, orgId, staffTerms);
    const otherOrg = "00000000-0000-4000-8000-00000000000b" as OrgId;
    await expect(t.preview(otherOrg, linkOf(t.sent[0]!).token)).rejects.toThrow(
      InvitationNotFoundError,
    );
  });
});

describe("acceptInvitation", () => {
  async function invited(accounts: Record<string, string> = {}) {
    const t = setup(accounts);
    await t.create(adminId, orgId, staffTerms);
    return { ...t, link: linkOf(t.sent[0]!) };
  }

  it("is refused while the organization is suspended, creating no account or member", async () => {
    const t = await invited();
    t.fake.orgStatus = "suspended";
    await expect(
      t.accept({ ...t.link, identity: null, password: "invitee-1234" }),
    ).rejects.toThrow(OrganizationSuspendedError);
    expect(t.admin.createConfirmedUser).not.toHaveBeenCalled();
    expect(t.fake.members.has(newUserId)).toBe(false);
    expect(t.fake.invitations[0]?.status).toBe("pending");
  });

  it("creates an account, makes it a member with the invited scope and signs it in", async () => {
    const t = await invited();
    const result = await t.accept({
      ...t.link,
      identity: null,
      password: "invitee-1234",
    });
    expect(result).toEqual({ orgId, session: t.session });
    expect(t.admin.createConfirmedUser).toHaveBeenCalledWith(
      "ola@example.com",
      "invitee-1234",
    );
    expect(t.signIn).toHaveBeenCalledWith("ola@example.com", "invitee-1234");
    expect(t.fake.members.get(newUserId)).toMatchObject({
      role: "staff",
      scope: "selected",
    });
    const membershipId = t.fake.members.get(newUserId)!.id;
    expect(t.fake.invitations[0]).toMatchObject({
      status: "accepted",
      acceptedBy: newUserId,
      membershipId,
    });
    expect(t.fake.audit.at(-1)).toEqual({
      actor: newUserId,
      record: {
        action: "staff.invitation.accepted",
        target: { type: "invitation", id: t.fake.invitations[0]!.id },
        payload: {
          role: "staff",
          venueScope: "selected",
          venueCount: 1,
          membershipId,
        },
      },
    });
    expect(t.fake.events.map((event) => event.type).slice(-2)).toEqual([
      "staff.invitation.accepted",
      "staff.membership.created",
    ]);
  });

  it("works once", async () => {
    const t = await invited();
    await t.accept({ ...t.link, identity: null, password: "invitee-1234" });
    await expect(
      t.accept({ ...t.link, identity: identity("ola@example.com") }),
    ).rejects.toThrow(InvitationClosedError);
  });

  it("lets a signed-in invitee accept with the same address, in any case", async () => {
    const t = await invited({ "ola@example.com": newUserId });
    const result = await t.accept({
      ...t.link,
      identity: identity("OLA@example.com"),
    });
    expect(result).toEqual({ orgId, session: null });
    expect(t.admin.createConfirmedUser).not.toHaveBeenCalled();
    expect(t.fake.members.has(newUserId)).toBe(true);
  });

  it("refuses someone signed in as another address", async () => {
    const t = await invited();
    await expect(
      t.accept({ ...t.link, identity: identity("someone@else.pl") }),
    ).rejects.toThrow(InvitationEmailMismatchError);
    expect(t.fake.invitations[0]!.status).toBe("pending");
  });

  it("asks an existing account to sign in first", async () => {
    const t = await invited({ "ola@example.com": newUserId });
    await expect(
      t.accept({ ...t.link, identity: null, password: "invitee-1234" }),
    ).rejects.toThrow(SignInRequiredError);
  });

  it("needs a password, and one that meets the policy, for a new account", async () => {
    const t = await invited();
    await expect(t.accept({ ...t.link, identity: null })).rejects.toThrow(
      InvalidInvitationError,
    );
    await expect(
      t.accept({ ...t.link, identity: null, password: "short" }),
    ).rejects.toThrow(expect.objectContaining({ problem: "too_short" }));
    vi.mocked(t.admin.createConfirmedUser).mockResolvedValueOnce({
      ok: false,
      reason: "weak_password",
    });
    await expect(
      t.accept({ ...t.link, identity: null, password: "leaked-password-1" }),
    ).rejects.toThrow(WeakPasswordError);
  });

  it("reports an account created meanwhile", async () => {
    const t = await invited();
    vi.mocked(t.admin.createConfirmedUser).mockResolvedValueOnce({
      ok: false,
      reason: "account_exists",
    });
    await expect(
      t.accept({ ...t.link, identity: null, password: "invitee-1234" }),
    ).rejects.toThrow(AccountExistsError);
  });

  it("refuses a member of the organization and leaves the invitation open", async () => {
    const t = await invited();
    // Became a member some other way after the invitation was sent.
    t.fake.members.set(newUserId, { id: "m-new", role: "staff", scope: "all" });
    await expect(
      t.accept({ ...t.link, identity: identity("ola@example.com") }),
    ).rejects.toThrow(AlreadyMemberError);
    expect(t.fake.invitations[0]!.status).toBe("pending");
  });

  it("refuses an expired invitation", async () => {
    const t = await invited();
    t.fake.now = new Date(t.fake.invitations[0]!.expiresAt);
    await expect(
      t.accept({ ...t.link, identity: null, password: "invitee-1234" }),
    ).rejects.toThrow(InvitationExpiredError);
    expect(t.admin.createConfirmedUser).not.toHaveBeenCalled();
  });
});
