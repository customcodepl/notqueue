import { describe, expect, it, vi } from "vitest";

import {
  NotAMemberError,
  NotFoundError,
  OrganizationSuspendedError,
} from "@/application/authz/errors";
import { parseOrgId, parseVenueId } from "@/core/tenancy/ids";
import { DEFAULT_VENUE_SETTINGS, type Venue } from "@/core/tenancy/venue";

import { createApi } from "../app";
import { Problem } from "../schemas/problem";
import { FAKE_IDENTITY, FAKE_VALID_TOKEN, fakeApiDeps } from "../testing";

const ORG = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const VENUE = "9b2f6c1e-1d0a-4c8e-8f43-2a7d5e6b9c10";
const auth = { Authorization: `Bearer ${FAKE_VALID_TOKEN}` };

const venue: Venue = {
  id: parseVenueId(VENUE),
  orgId: parseOrgId(ORG),
  slug: "demo-bistro",
  name: { pl: "Demo Bistro" },
  status: "active",
  settings: { ...DEFAULT_VENUE_SETTINGS, timezone: "Europe/Warsaw" },
};

async function codeOf(response: Response) {
  return Problem.parse(await response.json()).code;
}

describe("GET /me/memberships", () => {
  it("lists the caller's memberships", async () => {
    const listMyMemberships = vi.fn(() =>
      Promise.resolve([
        {
          orgId: parseOrgId(ORG),
          orgName: "Demo",
          orgStatus: "suspended" as const,
          role: "admin" as const,
          venues: [{ venueId: venue.id, name: venue.name }],
        },
      ]),
    );
    const api = createApi(fakeApiDeps({ listMyMemberships }));
    const response = await api.request("/api/v1/me/memberships", {
      headers: auth,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      memberships: [
        {
          orgId: ORG,
          orgName: "Demo",
          orgStatus: "suspended",
          role: "admin",
          venues: [{ venueId: VENUE, name: { pl: "Demo Bistro" } }],
        },
      ],
    });
    expect(listMyMemberships).toHaveBeenCalledWith(FAKE_IDENTITY.userId);
  });

  it("needs a session", async () => {
    const response = await createApi(fakeApiDeps()).request(
      "/api/v1/me/memberships",
    );
    expect(response.status).toBe(401);
  });
});

describe("GET /orgs/{orgId}", () => {
  it("answers the organization with the caller's role and venues", async () => {
    const getOrganization = vi.fn(() =>
      Promise.resolve({
        organization: {
          id: parseOrgId(ORG),
          name: "Demo",
          status: "active" as const,
        },
        role: "staff" as const,
        venues: [venue],
      }),
    );
    const api = createApi(fakeApiDeps({ getOrganization }));
    const response = await api.request(`/api/v1/orgs/${ORG.toUpperCase()}`, {
      headers: auth,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      orgId: ORG,
      name: "Demo",
      role: "staff",
      venues: [
        { venueId: VENUE, slug: "demo-bistro", name: { pl: "Demo Bistro" } },
      ],
    });
    expect(getOrganization).toHaveBeenCalledWith(FAKE_IDENTITY.userId, ORG);
  });

  it("answers 404 to a non-member", async () => {
    const api = createApi(
      fakeApiDeps({
        getOrganization: () => Promise.reject(new NotAMemberError()),
      }),
    );
    const response = await api.request(`/api/v1/orgs/${ORG}`, {
      headers: auth,
    });
    expect(response.status).toBe(404);
    expect(await codeOf(response)).toBe("not_found");
  });

  it("answers 403 organization_suspended to a member of a suspended organization", async () => {
    const api = createApi(
      fakeApiDeps({
        getOrganization: () => Promise.reject(new OrganizationSuspendedError()),
      }),
    );
    const response = await api.request(`/api/v1/orgs/${ORG}`, {
      headers: auth,
    });
    expect(response.status).toBe(403);
    expect(await codeOf(response)).toBe("organization_suspended");
  });

  it("rejects a malformed ID and needs a session", async () => {
    const api = createApi(fakeApiDeps());
    const malformed = await api.request("/api/v1/orgs/not-a-uuid", {
      headers: auth,
    });
    expect(malformed.status).toBe(400);
    expect(await codeOf(malformed)).toBe("validation_failed");
    expect((await api.request(`/api/v1/orgs/${ORG}`)).status).toBe(401);
  });
});

describe("GET /orgs/{orgId}/venues/{venueId}", () => {
  it("answers the venue's settings", async () => {
    const getVenue = vi.fn(() => Promise.resolve(venue));
    const api = createApi(fakeApiDeps({ getVenue }));
    const response = await api.request(`/api/v1/orgs/${ORG}/venues/${VENUE}`, {
      headers: auth,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      venueId: VENUE,
      slug: "demo-bistro",
      name: { pl: "Demo Bistro" },
      timezone: "Europe/Warsaw",
      defaultLocale: "pl",
      enabledLocales: ["pl", "en"],
      businessDayStart: "04:00",
    });
    expect(getVenue).toHaveBeenCalledWith(FAKE_IDENTITY.userId, ORG, VENUE);
  });

  it("answers 404 for a venue outside the scope", async () => {
    const api = createApi(
      fakeApiDeps({ getVenue: () => Promise.reject(new NotFoundError()) }),
    );
    const response = await api.request(`/api/v1/orgs/${ORG}/venues/${VENUE}`, {
      headers: auth,
    });
    expect(response.status).toBe(404);
    expect(await codeOf(response)).toBe("not_found");
  });
});
