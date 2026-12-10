import { describe, expect, it, vi } from "vitest";

import { parseUserId } from "@/core/auth/identity";
import type { Actor } from "@/core/authz/authorize";
import { ALL_VENUES, selectedVenues } from "@/core/authz/venue-scope";
import { parseOrgId, parseVenueId, type VenueId } from "@/core/tenancy/ids";
import {
  DEFAULT_VENUE_SETTINGS,
  type Organization,
  type Venue,
} from "@/core/tenancy/venue";

import { NotAMemberError, NotFoundError } from "../authz/errors";
import type {
  ActorTransactionContext,
  TenantUnitOfWork,
} from "../ports/tenant-unit-of-work";
import { getOrganization } from "./get-organization";
import { getVenue } from "./get-venue";

const userId = parseUserId("11111111-1111-4111-8111-111111111111");
const orgId = parseOrgId("00000000-0000-4000-8000-00000000000a");
const v1 = parseVenueId("00000000-0000-4000-8000-0000000000a1");
const v2 = parseVenueId("00000000-0000-4000-8000-0000000000a2");
const foreign = parseVenueId("00000000-0000-4000-8000-0000000000b1");

const organization: Organization = {
  id: orgId,
  name: "Org A",
  status: "active",
};

function venue(id: VenueId, slug: string): Venue {
  return {
    id,
    orgId,
    slug,
    name: { pl: slug },
    status: "active",
    settings: { ...DEFAULT_VENUE_SETTINGS, timezone: "Europe/Warsaw" },
  };
}
const venues = [venue(v1, "a1"), venue(v2, "a2")];

/** A tenant unit of work for `actor` (null: not a member) over org A's data. */
function tenants(actor: Omit<Actor, "userId" | "orgId"> | null) {
  const runAs = vi.fn(async (_userId, _orgId, fn) => {
    if (!actor) throw new NotAMemberError();
    const ctx: ActorTransactionContext = {
      orgId,
      outbox: { append: vi.fn() },
      organization: { get: () => Promise.resolve(organization) },
      venues: {
        list: () => Promise.resolve(venues),
        get: (id) => Promise.resolve(venues.find((v) => v.id === id) ?? null),
      },
      // Not used by these use cases.
      invitations: {} as ActorTransactionContext["invitations"],
      memberships: {} as ActorTransactionContext["memberships"],
      actor: { userId, orgId, ...actor },
      audit: { record: vi.fn() },
    };
    return fn(ctx);
  }) as TenantUnitOfWork["runAs"];
  return { run: vi.fn(), runAs, runAsInvitee: vi.fn() } as TenantUnitOfWork;
}

const admin = { role: "admin" as const, venueScope: ALL_VENUES };
const staff = { role: "staff" as const, venueScope: selectedVenues([v1]) };

describe("getOrganization", () => {
  it("shows an admin every venue", async () => {
    const view = await getOrganization({ tenants: tenants(admin) })(
      userId,
      orgId,
    );
    expect(view).toEqual({ organization, role: "admin", venues });
  });

  it("shows a scoped staff member only their venues", async () => {
    const view = await getOrganization({ tenants: tenants(staff) })(
      userId,
      orgId,
    );
    expect(view.role).toBe("staff");
    expect(view.venues.map((v) => v.id)).toEqual([v1]);
  });

  it("refuses a non-member", async () => {
    await expect(
      getOrganization({ tenants: tenants(null) })(userId, orgId),
    ).rejects.toThrow(NotAMemberError);
  });
});

describe("getVenue", () => {
  it("returns a venue in scope", async () => {
    expect(await getVenue({ tenants: tenants(staff) })(userId, orgId, v1)).toBe(
      venues[0],
    );
  });

  it("hides a venue outside the scope", async () => {
    await expect(
      getVenue({ tenants: tenants(staff) })(userId, orgId, v2),
    ).rejects.toThrow(NotFoundError);
  });

  it("hides a venue the organization doesn't have, even from an admin", async () => {
    await expect(
      getVenue({ tenants: tenants(admin) })(userId, orgId, foreign),
    ).rejects.toThrow(NotFoundError);
  });
});
