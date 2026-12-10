import { describe, expect, it, vi } from "vitest";

import {
  AlreadyMemberError,
  InvalidInvitationError,
  InvitationClosedError,
  InvitationEmailMismatchError,
  InvitationExpiredError,
  InvitationNotFoundError,
  SignInRequiredError,
  WeakPasswordError,
} from "@/application/invitations/errors";
import type { InvitationView } from "@/application/invitations/view";
import type { AuthSession } from "@/application/ports/auth-provider";
import { EmailUnavailableError } from "@/application/ports/email-sender";
import { selectedVenues } from "@/core/authz/venue-scope";
import { parseInvitationId } from "@/core/invitations/invitation";
import { parseOrgId, parseVenueId } from "@/core/tenancy/ids";

import { createApi } from "../app";
import { Problem } from "../schemas/problem";
import { FAKE_IDENTITY, FAKE_VALID_TOKEN, fakeApiDeps } from "../testing";

const ORG = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const VENUE = "9b2f6c1e-1d0a-4c8e-8f43-2a7d5e6b9c10";
const INVITATION = "5d1c2b3a-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const TOKEN = "A".repeat(43);
const auth = { Authorization: `Bearer ${FAKE_VALID_TOKEN}` };
const json = { "Content-Type": "application/json" };
const ORIGIN = "http://localhost";

const view: InvitationView = {
  invitationId: parseInvitationId(INVITATION),
  email: "ola@example.com",
  role: "staff",
  venueScope: "selected",
  venueIds: [parseVenueId(VENUE)],
  expiresAt: new Date("2026-12-17T10:00:00Z"),
  expired: false,
  createdAt: new Date("2026-12-10T10:00:00Z"),
};

async function problemOf(response: Response) {
  return Problem.parse(await response.json());
}

function post(
  api: ReturnType<typeof createApi>,
  path: string,
  body: unknown,
  headers = {},
) {
  return api.request(`/api/v1${path}`, {
    method: "POST",
    headers: { ...json, ...headers },
    body: JSON.stringify(body),
  });
}

describe("POST /orgs/{orgId}/invitations", () => {
  const body = {
    email: "ola@example.com",
    role: "staff",
    venueScope: "selected",
    venueIds: [VENUE],
    locale: "pl",
  };

  it("invites with the terms and the invite page of the request's origin", async () => {
    const createInvitation = vi.fn(() => Promise.resolve(view));
    const api = createApi(fakeApiDeps({ createInvitation }));
    const response = await post(api, `/orgs/${ORG}/invitations`, body, auth);
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      invitationId: INVITATION,
      email: "ola@example.com",
      role: "staff",
      venueScope: "selected",
      venueIds: [VENUE],
      expiresAt: "2026-12-17T10:00:00.000Z",
      expired: false,
      createdAt: "2026-12-10T10:00:00.000Z",
    });
    expect(createInvitation).toHaveBeenCalledWith(
      FAKE_IDENTITY.userId,
      parseOrgId(ORG),
      {
        email: "ola@example.com",
        role: "staff",
        venueScope: selectedVenues([parseVenueId(VENUE)]),
        locale: "pl",
        inviteUrl: `${ORIGIN}/invite`,
      },
    );
  });

  it.each([
    [new InvalidInvitationError("unknown_venue"), 400, "validation_failed"],
    [new AlreadyMemberError(), 409, "already_member"],
    [new EmailUnavailableError(), 503, "email_unavailable"],
  ])("maps %s to %i %s", async (error, status, code) => {
    const api = createApi(
      fakeApiDeps({ createInvitation: vi.fn(() => Promise.reject(error)) }),
    );
    const response = await post(api, `/orgs/${ORG}/invitations`, body, auth);
    expect(response.status).toBe(status);
    expect((await problemOf(response)).code).toBe(code);
  });

  it("names the field of invalid terms", async () => {
    const api = createApi(
      fakeApiDeps({
        createInvitation: vi.fn(() =>
          Promise.reject(new InvalidInvitationError("scope_not_allowed")),
        ),
      }),
    );
    const response = await post(api, `/orgs/${ORG}/invitations`, body, auth);
    expect((await problemOf(response)).errors).toEqual([
      { path: "body.venueIds", code: "scope_not_allowed" },
    ]);
  });

  it("validates the body and needs a session", async () => {
    const api = createApi(fakeApiDeps());
    const bad = await post(
      api,
      `/orgs/${ORG}/invitations`,
      { ...body, email: "x" },
      auth,
    );
    expect(bad.status).toBe(400);
    const anonymous = await post(api, `/orgs/${ORG}/invitations`, body);
    expect(anonymous.status).toBe(401);
  });
});

describe("the other admin routes", () => {
  it("lists with the server time", async () => {
    const now = new Date("2026-12-10T12:00:00Z");
    const api = createApi(
      fakeApiDeps({
        listInvitations: vi.fn(() =>
          Promise.resolve({ invitations: [view], now }),
        ),
      }),
    );
    const response = await api.request(`/api/v1/orgs/${ORG}/invitations`, {
      headers: auth,
    });
    expect(response.status).toBe(200);
    const data = (await response.json()) as {
      serverTime: string;
      invitations: unknown[];
    };
    expect(data.serverTime).toBe("2026-12-10T12:00:00.000Z");
    expect(data.invitations).toHaveLength(1);
  });

  it("resends and revokes, mapping a closed invitation to 410", async () => {
    const resendInvitation = vi.fn(() => Promise.resolve(view));
    const revokeInvitation = vi.fn(() =>
      Promise.reject(new InvitationClosedError()),
    );
    const api = createApi(fakeApiDeps({ resendInvitation, revokeInvitation }));
    const resent = await post(
      api,
      `/orgs/${ORG}/invitations/${INVITATION}/resend`,
      undefined,
      auth,
    );
    expect(resent.status).toBe(200);
    expect(resendInvitation).toHaveBeenCalledWith(
      FAKE_IDENTITY.userId,
      parseOrgId(ORG),
      parseInvitationId(INVITATION),
      `${ORIGIN}/invite`,
    );
    const revoked = await api.request(
      `/api/v1/orgs/${ORG}/invitations/${INVITATION}`,
      {
        method: "DELETE",
        headers: auth,
      },
    );
    expect(revoked.status).toBe(410);
    expect((await problemOf(revoked)).code).toBe("invitation_closed");
  });
});

describe("POST /invitations/preview", () => {
  it("shows the invitation with the server time", async () => {
    const previewInvitation = vi.fn(() =>
      Promise.resolve({
        organizationName: "Bistro",
        role: "staff" as const,
        venueNames: [{ pl: "Ogród" }],
        email: "ola@example.com",
        accountExists: false,
        expiresAt: new Date("2026-12-17T10:00:00Z"),
        now: new Date("2026-12-10T10:00:00Z"),
      }),
    );
    const api = createApi(fakeApiDeps({ previewInvitation }));
    const response = await post(api, "/invitations/preview", {
      orgId: ORG,
      token: TOKEN,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      organizationName: "Bistro",
      role: "staff",
      venueNames: [{ pl: "Ogród" }],
      email: "ola@example.com",
      accountExists: false,
      expiresAt: "2026-12-17T10:00:00.000Z",
      serverTime: "2026-12-10T10:00:00.000Z",
    });
    expect(previewInvitation).toHaveBeenCalledWith(parseOrgId(ORG), TOKEN);
  });

  it.each([
    [new InvitationNotFoundError(), 404, "invitation_not_found"],
    [new InvitationExpiredError(), 410, "invitation_expired"],
    [new InvitationClosedError(), 410, "invitation_closed"],
  ])("maps %s to %i %s", async (error, status, code) => {
    const api = createApi(
      fakeApiDeps({ previewInvitation: vi.fn(() => Promise.reject(error)) }),
    );
    const response = await post(api, "/invitations/preview", {
      orgId: ORG,
      token: TOKEN,
    });
    expect(response.status).toBe(status);
    expect((await problemOf(response)).code).toBe(code);
  });

  it("rejects a malformed token before any lookup", async () => {
    const previewInvitation = vi.fn();
    const api = createApi(fakeApiDeps({ previewInvitation }));
    const response = await post(api, "/invitations/preview", {
      orgId: ORG,
      token: "short",
    });
    expect(response.status).toBe(400);
    expect(previewInvitation).not.toHaveBeenCalled();
  });
});

describe("POST /invitations/accept", () => {
  it("sets the session cookies of a new account", async () => {
    const session = {
      accessToken: "at",
      refreshToken: "rt",
      expiresAt: new Date("2026-03-29T02:00:00Z"),
      identity: FAKE_IDENTITY,
    } satisfies AuthSession;
    const acceptInvitation = vi.fn(() =>
      Promise.resolve({ orgId: parseOrgId(ORG), session }),
    );
    const api = createApi(fakeApiDeps({ acceptInvitation }));
    const response = await post(api, "/invitations/accept", {
      orgId: ORG,
      token: TOKEN,
      password: "invitee-1234",
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ orgId: ORG });
    expect(response.headers.get("set-cookie")).toContain("HttpOnly");
    expect(acceptInvitation).toHaveBeenCalledWith({
      orgId: parseOrgId(ORG),
      token: TOKEN,
      identity: null,
      password: "invitee-1234",
    });
  });

  it("passes the signed-in identity and sets no cookies", async () => {
    const acceptInvitation = vi.fn(() =>
      Promise.resolve({ orgId: parseOrgId(ORG), session: null }),
    );
    const api = createApi(fakeApiDeps({ acceptInvitation }));
    const response = await post(
      api,
      "/invitations/accept",
      { orgId: ORG, token: TOKEN },
      auth,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(acceptInvitation).toHaveBeenCalledWith(
      expect.objectContaining({ identity: FAKE_IDENTITY }),
    );
  });

  it.each([
    [new SignInRequiredError(), 401, "unauthenticated"],
    [new InvitationEmailMismatchError(), 403, "invitation_email_mismatch"],
    [new WeakPasswordError("too_short"), 400, "validation_failed"],
  ])("maps %s to %i %s", async (error, status, code) => {
    const api = createApi(
      fakeApiDeps({ acceptInvitation: vi.fn(() => Promise.reject(error)) }),
    );
    const response = await post(api, "/invitations/accept", {
      orgId: ORG,
      token: TOKEN,
      password: "x",
    });
    expect(response.status).toBe(status);
    expect((await problemOf(response)).code).toBe(code);
  });
});
