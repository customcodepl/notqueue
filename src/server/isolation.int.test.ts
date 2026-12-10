import { randomBytes } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { routeAccesses, type RouteAccess } from "@/api/access";
import { createApi } from "@/api/app";
import { fakeApiDeps } from "@/api/testing";
import { getMe } from "@/application/auth/get-me";
import { listMyMemberships } from "@/application/authz/list-my-memberships";
import {
  acceptInvitation,
  previewInvitation,
} from "@/application/invitations/accept-invitation";
import {
  createInvitation,
  listInvitations,
  resendInvitation,
  revokeInvitation,
} from "@/application/invitations/manage-invitations";
import type { AccessTokenVerifier } from "@/application/ports/auth-provider";
import type { InvitationEmail } from "@/application/ports/invitation-mailer";
import { getOrganization } from "@/application/tenancy/get-organization";
import { getVenue } from "@/application/tenancy/get-venue";
import { parseUserId } from "@/core/auth/identity";
import { createDb } from "@/infra/db/client";
import { LOCAL_API_DATABASE_URL } from "@/infra/db/env";
import {
  createTestDb,
  deleteSeededTenants,
  seedTwoTenants,
  type SeededTenant,
} from "@/infra/db/testing";
import { withTransaction } from "@/infra/db/transaction";
import {
  drizzleTenantUnitOfWork,
  drizzleUserUnitOfWork,
} from "@/infra/db/unit-of-work";

// The per-endpoint cross-tenant isolation suite (ADR-0005, ADR-0033). It
// reads every route and its access class from the app's OpenAPI registry,
// so a new route is covered, or fails here, without anyone adding it by hand.
// The database is real and runs as the runtime role `notqueue_api`; tokens
// are fake (verification is covered by F-AUTH-LOGIN's tests).

/**
 * How to call each `tenant` route. Path parameters are filled from the
 * tenant under test (`{orgId}`, `{venueId}`, `{invitationId}`: its seeded
 * pending invitation); a route that needs a body or a query names it here.
 * A tenant route missing from this list fails the suite.
 */
const TENANT_REQUESTS: Readonly<Record<string, { body?: unknown }>> = {
  "GET /orgs/{orgId}": {},
  "GET /orgs/{orgId}/venues/{venueId}": {},
  "POST /orgs/{orgId}/invitations": {
    body: {
      email: "isolation@example.com",
      role: "staff",
      venueScope: "all",
      locale: "pl",
    },
  },
  "GET /orgs/{orgId}/invitations": {},
  // Resend runs before revoke (route order), both on the seeded invitation.
  "POST /orgs/{orgId}/invitations/{invitationId}/resend": {},
  "DELETE /orgs/{orgId}/invitations/{invitationId}": {},
};

/** Bodies for `user` and `public` routes that need one to pass validation. */
const BODIES: Readonly<Record<string, unknown>> = {
  "PUT /me/password": { password: "isolation-test-1" },
  "POST /auth/sign-in": { email: "nobody@example.com", password: "x" },
  "POST /auth/email-link": { email: "nobody@example.com", locale: "pl" },
  "POST /auth/password-reset": { email: "nobody@example.com", locale: "pl" },
  "POST /invitations/preview": {
    orgId: "00000000-0000-4000-8000-000000000000",
    token: "A".repeat(43),
  },
  "POST /invitations/accept": {
    orgId: "00000000-0000-4000-8000-000000000000",
    token: "A".repeat(43),
    password: "isolation-test-1",
  },
};

const owner = createTestDb();
const runtime = createDb(LOCAL_API_DATABASE_URL, 2);
afterAll(async () => {
  await runtime.pool.end();
  await owner.close();
});

const TOKEN_PREFIX = "isolation-token-";
const tokenOf = (userId: string) => `${TOKEN_PREFIX}${userId}`;

/** Any `isolation-token-<uuid>` is that user. */
const verifier: AccessTokenVerifier = {
  verify: (token) =>
    Promise.resolve(
      token.startsWith(TOKEN_PREFIX)
        ? {
            userId: parseUserId(token.slice(TOKEN_PREFIX.length)),
            email: "member@example.com",
            sessionId: "isolation",
          }
        : null,
    ),
};

const tenants = drizzleTenantUnitOfWork(() => runtime.db);
const users = drizzleUserUnitOfWork(() => runtime.db);
/** Invitation emails, for the link of the token case below. */
const sent: InvitationEmail[] = [];
const invitations = {
  tenants,
  // Nobody has an account; accepting would need one created (not here).
  admin: {
    findUserIdByEmail: () => Promise.resolve(null),
    createConfirmedUser: () =>
      Promise.resolve({
        ok: false as const,
        reason: "account_exists" as const,
      }),
  },
  mailer: {
    send: (email: InvitationEmail) => {
      sent.push(email);
      return Promise.resolve();
    },
  },
  randomBytes: (size: number) => new Uint8Array(randomBytes(size)),
};
const api = createApi({
  ...fakeApiDeps(),
  auth: { verifier, provider: fakeApiDeps().auth.provider },
  getMe: getMe({ users }),
  listMyMemberships: listMyMemberships({ users }),
  getOrganization: getOrganization({ tenants }),
  getVenue: getVenue({ tenants }),
  createInvitation: createInvitation(invitations),
  listInvitations: listInvitations(invitations),
  resendInvitation: resendInvitation(invitations),
  revokeInvitation: revokeInvitation(invitations),
  previewInvitation: previewInvitation(invitations),
  acceptInvitation: acceptInvitation({
    ...invitations,
    signIn: () => Promise.reject(new Error("unexpected signIn")),
  }),
});

const routes = routeAccesses(api);
const keyOf = (route: RouteAccess) => `${route.method} ${route.path}`;
const byAccess = (access: RouteAccess["access"]) =>
  routes.filter((route) => route.access === access);

let a: SeededTenant;
let b: SeededTenant;

beforeAll(async () => {
  ({ a, b } = await withTransaction(owner.db, seedTwoTenants));
});

afterAll(async () => {
  await deleteSeededTenants(owner.db, [a, b]);
});

/** Every ID of `tenant` that must never appear in another tenant's answer. */
function idsOf(tenant: SeededTenant): string[] {
  return [
    tenant.orgId,
    tenant.venueId,
    tenant.secondVenueId,
    tenant.adminUserId,
    tenant.staffUserId,
    tenant.staffMembershipId,
    tenant.invitationId,
  ];
}

function pathFor(
  route: RouteAccess,
  params: { orgId: string; venueId: string; invitationId?: string },
) {
  return route.path.replace(/\{(\w+)\}/g, (_, name: string) => {
    if (name === "orgId") return params.orgId;
    if (name === "venueId") return params.venueId;
    if (name === "invitationId" && params.invitationId) {
      return params.invitationId;
    }
    throw new Error(`No value for path parameter {${name}} in ${keyOf(route)}`);
  });
}

async function call(
  route: RouteAccess,
  path: string,
  userId: string | null,
  body: unknown,
) {
  const headers: Record<string, string> = {};
  if (userId) headers.Authorization = `Bearer ${tokenOf(userId)}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await api.request(`/api/v1${path}`, {
    method: route.method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, text: await response.text() };
}

function expectNoneOf(text: string, ids: string[]) {
  for (const id of ids) expect(text).not.toContain(id);
}

describe("the route registry", () => {
  it("gives every route an access class", () => {
    expect(routes.length).toBeGreaterThan(0);
    for (const route of routes) {
      expect(
        route.access,
        `${keyOf(route)} needs an access class (defineRoute in src/api/access.ts)`,
      ).toBeDefined();
    }
  });

  it("has a request recipe for every tenant route, and no stale ones", () => {
    const tenantRoutes = byAccess("tenant").map(keyOf).sort();
    expect(
      Object.keys(TENANT_REQUESTS).sort(),
      "TENANT_REQUESTS in src/server/isolation.int.test.ts must list exactly the tenant routes",
    ).toEqual(tenantRoutes);
  });
});

describe.each(byAccess("tenant").map((route) => [keyOf(route), route]))(
  "tenant route %s",
  (key, route) => {
    const body = () => TENANT_REQUESTS[key]?.body;
    const own = () => ({
      orgId: a.orgId,
      venueId: a.venueId,
      invitationId: a.invitationId,
    });

    it("answers a member of A with A's data, and none of B's", async () => {
      const result = await call(
        route,
        pathFor(route, own()),
        a.adminUserId,
        body(),
      );
      expect(result.status, result.text).toBeLessThan(400);
      expectNoneOf(result.text, idsOf(b));
    });

    it("answers 404 to a member of A for B's organization", async () => {
      const result = await call(
        route,
        pathFor(route, {
          orgId: b.orgId,
          venueId: b.venueId,
          invitationId: b.invitationId,
        }),
        a.adminUserId,
        body(),
      );
      expect(result.status, result.text).toBe(404);
      expect(JSON.parse(result.text)).toMatchObject({ code: "not_found" });
      expectNoneOf(result.text, idsOf(b));
    });

    if (route.path.includes("{venueId}")) {
      it("answers 404 for B's venue under A's organization", async () => {
        const result = await call(
          route,
          pathFor(route, { orgId: a.orgId, venueId: b.venueId }),
          a.adminUserId,
          body(),
        );
        expect(result.status, result.text).toBe(404);
        expectNoneOf(result.text, idsOf(b));
      });

      it("answers 404 to a scoped staff member for a venue outside the scope", async () => {
        const inScope = await call(
          route,
          pathFor(route, own()),
          a.staffUserId,
          body(),
        );
        expect(inScope.status, inScope.text).not.toBe(404);
        const outOfScope = await call(
          route,
          pathFor(route, { orgId: a.orgId, venueId: a.secondVenueId }),
          a.staffUserId,
          body(),
        );
        expect(outOfScope.status, outOfScope.text).toBe(404);
        expect(outOfScope.text).not.toContain(a.secondVenueId);
      });
    }

    it("answers 401 without a session", async () => {
      const result = await call(route, pathFor(route, own()), null, body());
      expect(result.status).toBe(401);
    });
  },
);

describe.each(byAccess("user").map((route) => [keyOf(route), route]))(
  "user route %s",
  (key, route) => {
    it("shows a member of A none of B's data", async () => {
      const result = await call(route, route.path, a.adminUserId, BODIES[key]);
      expect(result.status, result.text).toBeLessThan(500);
      expectNoneOf(result.text, idsOf(b));
    });
  },
);

describe.each(byAccess("public").map((route) => [keyOf(route), route]))(
  "public route %s",
  (key, route) => {
    it("answers with no tenant's data", async () => {
      const result = await call(route, route.path, null, BODIES[key]);
      expectNoneOf(result.text, [...idsOf(a), ...idsOf(b)]);
    });
  },
);

if (route("POST /invitations/preview")) {
  describe("an invitation link with another organization's ID", () => {
    it("finds nothing in B with a token of A (ADR-0036)", async () => {
      const create = route("POST /orgs/{orgId}/invitations")!;
      const created = await call(
        create,
        pathFor(create, { orgId: a.orgId, venueId: a.venueId }),
        a.adminUserId,
        {
          email: "link@example.com",
          role: "staff",
          venueScope: "all",
          locale: "en",
        },
      );
      expect(created.status, created.text).toBe(201);
      const token = new URL(sent.at(-1)!.link).hash.match(/t=([\w-]+)/)![1];
      const preview = route("POST /invitations/preview")!;

      const own = await call(preview, preview.path, null, {
        orgId: a.orgId,
        token,
      });
      expect(own.status, own.text).toBe(200);
      const other = await call(preview, preview.path, null, {
        orgId: b.orgId,
        token,
      });
      expect(other.status, other.text).toBe(404);
      expect(JSON.parse(other.text)).toMatchObject({
        code: "invitation_not_found",
      });
      expectNoneOf(other.text, [...idsOf(a), ...idsOf(b)]);
    });
  });
}

function route(key: string): RouteAccess | undefined {
  return routes.find((r) => keyOf(r) === key);
}

describe("GET /me/memberships", () => {
  it("lists A for A's admin (positive control)", async () => {
    const route = routes.find((r) => keyOf(r) === "GET /me/memberships")!;
    const result = await call(route, route.path, a.adminUserId, undefined);
    expect(result.status).toBe(200);
    expect(result.text).toContain(a.orgId);
  });
});
