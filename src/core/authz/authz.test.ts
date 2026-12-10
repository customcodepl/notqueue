import { describe, expect, it } from "vitest";

import { parseUserId } from "../auth/identity";
import { parseOrgId, parseVenueId } from "../tenancy/ids";
import { authorize, type Actor } from "./authorize";
import {
  hasPermission,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  type Permission,
} from "./permissions";
import { isRole, ROLES } from "./role";
import {
  ALL_VENUES,
  includesVenue,
  inScope,
  isScopeAllowed,
  selectedVenues,
} from "./venue-scope";

const venueA1 = parseVenueId("00000000-0000-4000-8000-0000000000a1");
const venueA2 = parseVenueId("00000000-0000-4000-8000-0000000000a2");

function actor(overrides: Partial<Actor> = {}): Actor {
  return {
    userId: parseUserId("11111111-1111-4111-8111-111111111111"),
    orgId: parseOrgId("00000000-0000-4000-8000-00000000000a"),
    role: "staff",
    venueScope: selectedVenues([venueA1]),
    ...overrides,
  };
}

describe("roles", () => {
  it("are admin and staff", () => {
    expect(ROLES).toEqual(["admin", "staff"]);
    expect(isRole("admin")).toBe(true);
    expect(isRole("owner")).toBe(false);
    expect(isRole(undefined)).toBe(false);
  });
});

describe("the permission map", () => {
  // The map, written out: a change to it must change this table too.
  const expected: Record<Permission, { admin: boolean; staff: boolean }> = {
    "org.read": { admin: true, staff: true },
    "venue.read": { admin: true, staff: true },
    "queue.operate": { admin: true, staff: true },
    "venue.configure": { admin: true, staff: false },
    "queue.configure": { admin: true, staff: false },
    "staff.manage": { admin: true, staff: false },
    "stats.read": { admin: true, staff: false },
  };

  it.each(PERMISSIONS)("grants %s as documented", (permission) => {
    expect(hasPermission("admin", permission)).toBe(expected[permission].admin);
    expect(hasPermission("staff", permission)).toBe(expected[permission].staff);
  });

  it("gives the admin every permission and staff a subset", () => {
    expect([...ROLE_PERMISSIONS.admin].sort()).toEqual([...PERMISSIONS].sort());
    for (const permission of ROLE_PERMISSIONS.staff) {
      expect(ROLE_PERMISSIONS.admin.has(permission)).toBe(true);
    }
  });

  it("grants every permission to at least one role", () => {
    for (const permission of PERMISSIONS) {
      expect(ROLES.some((role) => hasPermission(role, permission))).toBe(true);
    }
  });
});

describe("venue scope", () => {
  it("includes every venue with all, only the selected ones otherwise", () => {
    expect(includesVenue(ALL_VENUES, venueA2)).toBe(true);
    expect(includesVenue(selectedVenues([venueA1]), venueA1)).toBe(true);
    expect(includesVenue(selectedVenues([venueA1]), venueA2)).toBe(false);
  });

  it("treats an empty selection as no venues", () => {
    expect(includesVenue(selectedVenues([]), venueA1)).toBe(false);
  });

  it("allows an admin only every venue", () => {
    expect(isScopeAllowed("admin", ALL_VENUES)).toBe(true);
    expect(isScopeAllowed("admin", selectedVenues([venueA1]))).toBe(false);
    expect(isScopeAllowed("staff", selectedVenues([venueA1]))).toBe(true);
    expect(isScopeAllowed("staff", ALL_VENUES)).toBe(true);
  });

  it("filters items to the scope, keeping their order", () => {
    const items = [{ id: venueA2 }, { id: venueA1 }];
    expect(inScope(ALL_VENUES, items, (item) => item.id)).toEqual(items);
    expect(
      inScope(selectedVenues([venueA1]), items, (item) => item.id),
    ).toEqual([{ id: venueA1 }]);
  });
});

describe("authorize", () => {
  it("allows a permission the role has", () => {
    expect(authorize(actor(), "org.read")).toBe("ok");
    expect(authorize(actor(), "queue.operate", venueA1)).toBe("ok");
  });

  it("forbids a permission the role lacks", () => {
    expect(authorize(actor(), "staff.manage")).toBe("forbidden");
    expect(authorize(actor(), "venue.configure", venueA1)).toBe("forbidden");
  });

  it("hides a venue outside the scope, before checking the permission", () => {
    expect(authorize(actor(), "queue.operate", venueA2)).toBe("not_found");
    expect(authorize(actor(), "venue.configure", venueA2)).toBe("not_found");
  });

  it("lets an admin do everything in every venue", () => {
    const admin = actor({ role: "admin", venueScope: ALL_VENUES });
    for (const permission of PERMISSIONS) {
      expect(authorize(admin, permission, venueA2)).toBe("ok");
    }
  });
});
