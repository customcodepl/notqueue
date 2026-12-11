import { describe, expect, it, vi } from "vitest";

import { NotFoundError } from "@/application/authz/errors";
import { InvitationPendingError } from "@/application/invitations/errors";
import type { InvitationView } from "@/application/invitations/view";
import {
  InvalidTenantError,
  VenueSlugTakenError,
} from "@/application/platform/errors";
import { EmailUnavailableError } from "@/application/ports/email-sender";
import { parseInvitationId } from "@/core/invitations/invitation";
import { parseOrgId, parseVenueId } from "@/core/tenancy/ids";
import type { RetentionDays } from "@/core/tenancy/retention";
import { DEFAULT_VENUE_SETTINGS, type Venue } from "@/core/tenancy/venue";

import { createApi, type ApiDeps } from "../app";
import { Problem } from "../schemas/problem";
import { FAKE_IDENTITY, FAKE_VALID_TOKEN, fakeApiDeps } from "../testing";

const ORG = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const VENUE = "9b2f6c1e-1d0a-4c8e-8f43-2a7d5e6b9c10";
const INVITATION = "5d1c2b3a-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const auth = {
  Authorization: `Bearer ${FAKE_VALID_TOKEN}`,
  "Content-Type": "application/json",
};

const venue: Venue = {
  id: parseVenueId(VENUE),
  orgId: parseOrgId(ORG),
  slug: "bistro-rynek",
  name: { pl: "Rynek" },
  status: "active",
  settings: { ...DEFAULT_VENUE_SETTINGS, timezone: "Europe/Warsaw" },
};

const organization = {
  id: parseOrgId(ORG),
  name: "Bistro",
  status: "active" as const,
  retentionDays: 30 as RetentionDays,
  createdAt: new Date("2026-12-01T09:00:00Z"),
};

const invitation: InvitationView = {
  invitationId: parseInvitationId(INVITATION),
  email: "ola@example.com",
  role: "admin",
  venueScope: "all",
  venueIds: [],
  expiresAt: new Date("2026-12-17T10:00:00Z"),
  expired: false,
  createdAt: new Date("2026-12-10T10:00:00Z"),
};

/** The API with the caller as an operator, unless `operator` is false. */
function api(overrides: Partial<ApiDeps> = {}, operator = true) {
  return createApi(
    fakeApiDeps({
      isOperator: vi.fn(() => Promise.resolve(operator)),
      ...overrides,
    }),
  );
}

async function send(
  app: ReturnType<typeof api>,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = auth,
) {
  const response = await app.request(`/api/v1/platform${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return response;
}

const codeOf = async (response: Response) =>
  Problem.parse(await response.json()).code;

const tenantBody = {
  name: "Bistro",
  venue: {
    name: "Rynek",
    slug: "bistro-rynek",
    timezone: "Europe/Warsaw",
    defaultLocale: "pl",
  },
  admin: { email: "ola@example.com", locale: "pl" },
};

describe("the operator guard", () => {
  it("answers 401 without a session and 404 to a non-operator, before validating the body", async () => {
    const createTenant = vi.fn();
    const anonymous = await send(
      api({ createTenant }),
      "POST",
      "/organizations",
      { not: "valid" },
      { "Content-Type": "application/json" },
    );
    expect(anonymous.status).toBe(401);
    expect(await codeOf(anonymous)).toBe("unauthenticated");

    const member = await send(
      api({ createTenant }, false),
      "POST",
      "/organizations",
      { not: "valid" },
    );
    expect(member.status).toBe(404);
    expect(await codeOf(member)).toBe("not_found");
    expect(createTenant).not.toHaveBeenCalled();
  });

  it("asks about the caller's own user", async () => {
    const isOperator = vi.fn(() => Promise.resolve(false));
    await send(api({ isOperator }), "GET", "/organizations");
    expect(isOperator).toHaveBeenCalledWith(FAKE_IDENTITY.userId);
  });
});

describe("GET /platform/organizations", () => {
  it("lists the organizations", async () => {
    const listOrganizations = vi.fn(() =>
      Promise.resolve([
        {
          id: parseOrgId(ORG),
          name: "Bistro",
          status: "suspended" as const,
          venueCount: 2,
          memberCount: 3,
          createdAt: organization.createdAt,
        },
      ]),
    );
    const response = await send(
      api({ listOrganizations }),
      "GET",
      "/organizations",
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      organizations: [
        {
          orgId: ORG,
          name: "Bistro",
          status: "suspended",
          venueCount: 2,
          memberCount: 3,
          createdAt: "2026-12-01T09:00:00.000Z",
        },
      ],
    });
    expect(listOrganizations).toHaveBeenCalledWith(FAKE_IDENTITY.userId);
  });
});

describe("POST /platform/organizations", () => {
  it("creates a tenant with the invite page on the request's origin", async () => {
    const createTenant = vi.fn(() =>
      Promise.resolve({
        orgId: parseOrgId(ORG),
        venueId: parseVenueId(VENUE),
        invitation,
      }),
    );
    const response = await send(
      api({ createTenant }),
      "POST",
      "/organizations",
      tenantBody,
    );
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      orgId: ORG,
      venueId: VENUE,
      invitation: { invitationId: INVITATION, role: "admin" },
    });
    expect(createTenant).toHaveBeenCalledWith(FAKE_IDENTITY.userId, {
      ...tenantBody,
      inviteUrl: "http://localhost/invite",
    });
  });

  it("answers validation_failed with one error per field", async () => {
    const createTenant = vi.fn(() =>
      Promise.reject(
        new InvalidTenantError([
          { field: "name", problem: "blank" },
          { field: "venue.timezone", problem: "invalid_time_zone" },
        ]),
      ),
    );
    const response = await send(
      api({ createTenant }),
      "POST",
      "/organizations",
      tenantBody,
    );
    expect(response.status).toBe(400);
    expect(Problem.parse(await response.json())).toMatchObject({
      code: "validation_failed",
      errors: [
        { path: "body.name", code: "blank" },
        { path: "body.venue.timezone", code: "invalid_time_zone" },
      ],
    });
  });

  it.each([
    [new VenueSlugTakenError(), 409, "venue_slug_taken"],
    [new EmailUnavailableError(), 503, "email_unavailable"],
  ])("maps %s to %i %s", async (error, status, code) => {
    const response = await send(
      api({ createTenant: () => Promise.reject(error) }),
      "POST",
      "/organizations",
      tenantBody,
    );
    expect(response.status).toBe(status);
    expect(await codeOf(response)).toBe(code);
  });
});

describe("GET and PATCH /platform/organizations/{orgId}", () => {
  it("answers the details with serverTime", async () => {
    const getOrganizationDetails = vi.fn(() =>
      Promise.resolve({
        organization,
        venues: [venue],
        memberCount: 1,
        invitations: [invitation],
        now: new Date("2026-12-10T12:00:00Z"),
      }),
    );
    const response = await send(
      api({ getOrganizationDetails }),
      "GET",
      `/organizations/${ORG}`,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      orgId: ORG,
      retentionDays: 30,
      venues: [
        {
          venueId: VENUE,
          slug: "bistro-rynek",
          status: "active",
          timezone: "Europe/Warsaw",
          defaultLocale: "pl",
        },
      ],
      memberCount: 1,
      invitations: [{ invitationId: INVITATION }],
      serverTime: "2026-12-10T12:00:00.000Z",
    });
  });

  it("answers 404 for an unknown organization", async () => {
    const response = await send(
      api({
        getOrganizationDetails: () => Promise.reject(new NotFoundError()),
      }),
      "GET",
      `/organizations/${ORG}`,
    );
    expect(response.status).toBe(404);
  });

  it("passes status and retention days to the update", async () => {
    const updateOrganization = vi.fn(() =>
      Promise.resolve({ ...organization, status: "suspended" as const }),
    );
    const response = await send(
      api({ updateOrganization }),
      "PATCH",
      `/organizations/${ORG}`,
      { status: "suspended", retentionDays: 60 },
    );
    expect(response.status).toBe(200);
    expect((await response.json()).status).toBe("suspended");
    expect(updateOrganization).toHaveBeenCalledWith(FAKE_IDENTITY.userId, ORG, {
      status: "suspended",
      retentionDays: 60,
    });
  });

  it("refuses an unknown status in the schema", async () => {
    const response = await send(api(), "PATCH", `/organizations/${ORG}`, {
      status: "deleted",
    });
    expect(response.status).toBe(400);
  });
});

describe("venues and invitations", () => {
  it("adds a venue and changes its status", async () => {
    const addVenue = vi.fn(() => Promise.resolve(venue));
    const setVenueStatus = vi.fn(() =>
      Promise.resolve({ ...venue, status: "suspended" as const }),
    );
    const app = api({ addVenue, setVenueStatus });
    const added = await send(
      app,
      "POST",
      `/organizations/${ORG}/venues`,
      tenantBody.venue,
    );
    expect(added.status).toBe(201);
    const patched = await send(
      app,
      "PATCH",
      `/organizations/${ORG}/venues/${VENUE}`,
      { status: "suspended" },
    );
    expect(patched.status).toBe(200);
    expect((await patched.json()).status).toBe("suspended");
    expect(setVenueStatus).toHaveBeenCalledWith(
      FAKE_IDENTITY.userId,
      ORG,
      VENUE,
      "suspended",
    );
  });

  it("invites, resends and revokes, with the invitation errors of F-AUTH-INVITES", async () => {
    const inviteOrganizationAdmin = vi.fn(() => Promise.resolve(invitation));
    const resendOrganizationInvitation = vi.fn(() =>
      Promise.resolve(invitation),
    );
    const revokeOrganizationInvitation = vi.fn(() => Promise.resolve());
    const app = api({
      inviteOrganizationAdmin,
      resendOrganizationInvitation,
      revokeOrganizationInvitation,
    });
    const base = `/organizations/${ORG}/invitations`;
    expect(
      (
        await send(app, "POST", base, {
          email: "ola@example.com",
          locale: "en",
        })
      ).status,
    ).toBe(201);
    expect(inviteOrganizationAdmin).toHaveBeenCalledWith(
      FAKE_IDENTITY.userId,
      ORG,
      {
        email: "ola@example.com",
        locale: "en",
        inviteUrl: "http://localhost/invite",
      },
    );
    expect(
      (await send(app, "POST", `${base}/${INVITATION}/resend`)).status,
    ).toBe(200);
    expect((await send(app, "DELETE", `${base}/${INVITATION}`)).status).toBe(
      204,
    );

    const pending = await send(
      api({
        inviteOrganizationAdmin: () =>
          Promise.reject(new InvitationPendingError()),
      }),
      "POST",
      base,
      { email: "ola@example.com", locale: "en" },
    );
    expect(pending.status).toBe(409);
    expect(await codeOf(pending)).toBe("invitation_pending");
  });
});
