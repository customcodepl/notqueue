import { describe, expect, it } from "vitest";

import { ALL_VENUES, selectedVenues } from "../authz/venue-scope";
import { parseOrgId, parseVenueId } from "../tenancy/ids";
import { isEmail, MAX_EMAIL_LENGTH, normalizeEmail } from "../auth/email";
import {
  checkInvitationTerms,
  invitationState,
  parseInvitationId,
  transition,
  type InvitationTerms,
} from "./invitation";
import {
  hashInvitationToken,
  INVITATION_TOKEN_BYTES,
  invitationLinkFragment,
  invitationTokenFrom,
  isInvitationToken,
  parseInvitationLinkFragment,
} from "./token";

const orgId = parseOrgId("00000000-0000-4000-8000-00000000000a");
const venue = parseVenueId("00000000-0000-4000-8000-0000000000a1");
const expiresAt = new Date("2026-12-17T10:00:00Z");
const before = new Date("2026-12-17T09:59:59.999Z");

function bytes(fill: number): Uint8Array {
  return new Uint8Array(INVITATION_TOKEN_BYTES).fill(fill);
}

describe("email", () => {
  it("is trimmed and lower-cased", () => {
    expect(normalizeEmail("  Ola.Nowak@Example.COM ")).toBe(
      "ola.nowak@example.com",
    );
  });

  it("accepts plausible addresses only", () => {
    expect(isEmail("ola@example.com")).toBe(true);
    expect(isEmail("ola@example")).toBe(false);
    expect(isEmail("ola example@x.pl")).toBe(false);
    expect(isEmail("@example.com")).toBe(false);
    expect(isEmail(`${"a".repeat(MAX_EMAIL_LENGTH)}@x.pl`)).toBe(false);
  });
});

describe("invitation terms", () => {
  const terms: InvitationTerms = {
    email: " Ola@Example.com",
    role: "staff",
    venueScope: selectedVenues([venue]),
    locale: "pl",
  };

  it("normalizes the address", () => {
    const result = checkInvitationTerms(terms);
    expect(result).toEqual({
      ok: true,
      terms: { ...terms, email: "ola@example.com" },
    });
  });

  it("refuses an implausible address", () => {
    expect(checkInvitationTerms({ ...terms, email: "ola" })).toEqual({
      ok: false,
      problem: "invalid_email",
    });
  });

  it("gives an admin every venue", () => {
    expect(checkInvitationTerms({ ...terms, role: "admin" })).toEqual({
      ok: false,
      problem: "scope_not_allowed",
    });
    expect(
      checkInvitationTerms({ ...terms, role: "admin", venueScope: ALL_VENUES })
        .ok,
    ).toBe(true);
  });

  it("needs at least one selected venue", () => {
    expect(
      checkInvitationTerms({ ...terms, venueScope: selectedVenues([]) }),
    ).toEqual({ ok: false, problem: "no_venues" });
  });
});

describe("invitation state machine", () => {
  const pending = { status: "pending" as const, expiresAt };

  it("is expired from the expiry instant on", () => {
    expect(invitationState(pending, before)).toBe("pending");
    expect(invitationState(pending, expiresAt)).toBe("expired");
    expect(invitationState({ ...pending, status: "accepted" }, expiresAt)).toBe(
      "accepted",
    );
  });

  it("accepts, resends and revokes a pending invitation", () => {
    expect(transition(pending, "accept", before)).toEqual({
      ok: true,
      status: "accepted",
    });
    expect(transition(pending, "resend", before)).toEqual({
      ok: true,
      status: "pending",
    });
    expect(transition(pending, "revoke", before)).toEqual({
      ok: true,
      status: "revoked",
    });
  });

  it("can't accept an expired invitation, but can resend or revoke it", () => {
    expect(transition(pending, "accept", expiresAt)).toEqual({
      ok: false,
      problem: "expired",
    });
    expect(transition(pending, "resend", expiresAt).ok).toBe(true);
    expect(transition(pending, "revoke", expiresAt).ok).toBe(true);
  });

  it.each(["accepted", "revoked"] as const)(
    "does nothing to an invitation that is %s",
    (status) => {
      for (const action of ["accept", "resend", "revoke"] as const) {
        expect(transition({ status, expiresAt }, action, before)).toEqual({
          ok: false,
          problem: "closed",
        });
      }
    },
  );
});

describe("invitation token", () => {
  it("is base64url of 32 bytes", () => {
    const token = invitationTokenFrom(bytes(255));
    expect(token).toHaveLength(43);
    expect(isInvitationToken(token)).toBe(true);
    expect(token).not.toMatch(/[+/=]/);
    expect(() => invitationTokenFrom(new Uint8Array(16))).toThrow(RangeError);
  });

  it("rejects anything else", () => {
    expect(isInvitationToken("short")).toBe(false);
    expect(isInvitationToken(`${"a".repeat(42)}=`)).toBe(false);
    expect(isInvitationToken(undefined)).toBe(false);
  });

  it("hashes to 32 bytes, differently per token", () => {
    const a = hashInvitationToken(invitationTokenFrom(bytes(1)));
    const b = hashInvitationToken(invitationTokenFrom(bytes(2)));
    expect(a).toHaveLength(32);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);
    expect(
      Buffer.from(a).equals(
        Buffer.from(hashInvitationToken(invitationTokenFrom(bytes(1)))),
      ),
    ).toBe(true);
  });
});

describe("invitation link fragment", () => {
  const token = invitationTokenFrom(bytes(7));

  it("round-trips the organization and token", () => {
    const fragment = invitationLinkFragment(orgId, token);
    expect(fragment).toBe(`o=${orgId}&t=${token}`);
    expect(parseInvitationLinkFragment(`#${fragment}`)).toEqual({
      orgId,
      token,
    });
  });

  it("is null when a part is missing or malformed", () => {
    expect(parseInvitationLinkFragment(`o=${orgId}`)).toBeNull();
    expect(parseInvitationLinkFragment(`o=nope&t=${token}`)).toBeNull();
    expect(parseInvitationLinkFragment(`o=${orgId}&t=short`)).toBeNull();
    expect(parseInvitationLinkFragment("")).toBeNull();
  });
});

describe("invitation ID", () => {
  it("is a lower-cased UUID", () => {
    expect(parseInvitationId("ABCDEF00-0000-4000-8000-000000000001")).toBe(
      "abcdef00-0000-4000-8000-000000000001",
    );
    expect(() => parseInvitationId("1")).toThrow(TypeError);
  });
});
