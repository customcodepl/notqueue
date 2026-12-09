import { describe, expect, it } from "vitest";

import { parseUserId } from "@/core/auth/identity";
import type { Actor } from "@/core/authz/authorize";
import { selectedVenues } from "@/core/authz/venue-scope";
import { parseOrgId, parseVenueId } from "@/core/tenancy/ids";

import { ForbiddenError, NotFoundError } from "./errors";
import { requirePermission } from "./require-permission";

const venue = parseVenueId("00000000-0000-4000-8000-0000000000a1");
const otherVenue = parseVenueId("00000000-0000-4000-8000-0000000000a2");

const staff: Actor = {
  userId: parseUserId("11111111-1111-4111-8111-111111111111"),
  orgId: parseOrgId("00000000-0000-4000-8000-00000000000a"),
  role: "staff",
  venueScope: selectedVenues([venue]),
};

describe("requirePermission", () => {
  it("passes when authorized", () => {
    expect(() =>
      requirePermission(staff, "queue.operate", venue),
    ).not.toThrow();
  });

  it("throws NotFoundError for a venue outside the scope", () => {
    expect(() => requirePermission(staff, "queue.operate", otherVenue)).toThrow(
      NotFoundError,
    );
  });

  it("throws ForbiddenError for a permission the role lacks", () => {
    expect(() => requirePermission(staff, "staff.manage")).toThrow(
      ForbiddenError,
    );
  });
});
