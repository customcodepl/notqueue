import type { UserId } from "../auth/identity";
import type { Role } from "../authz/role";
import { isScopeAllowed, type VenueScope } from "../authz/venue-scope";
import type { Locale } from "../i18n/locale";
import { isUuid, type OrgId } from "../tenancy/ids";
import { isEmail, normalizeEmail } from "../auth/email";

declare const brand: unique symbol;

export type InvitationId = string & { readonly [brand]: "InvitationId" };

export function parseInvitationId(value: unknown): InvitationId {
  if (!isUuid(value)) throw new TypeError("InvitationId must be a UUID");
  return value.toLowerCase() as InvitationId;
}

/** How long an invitation stays valid after it is sent or resent (ADR-0036). The database default matches. */
export const INVITATION_VALIDITY_DAYS = 7;

/** Most pending invitations an organization may have at once (Brevo's daily cap, F-AUTH-INVITES). */
export const MAX_PENDING_INVITATIONS = 50;

/** The stored status. "Expired" isn't stored: it follows from `expiresAt`. */
export const INVITATION_STATUSES = ["pending", "accepted", "revoked"] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

/** What a reader sees: the stored status, with a pending one past its expiry shown as `expired`. */
export type InvitationState = InvitationStatus | "expired";

/** An invitation to join an organization with a role and a venue scope. */
export interface Invitation {
  readonly id: InvitationId;
  readonly orgId: OrgId;
  /** PII: normalized; never log it or put it in an event or audit payload. */
  readonly email: string;
  readonly role: Role;
  readonly venueScope: VenueScope;
  /** The language of the invitation email. */
  readonly locale: Locale;
  readonly status: InvitationStatus;
  readonly expiresAt: Date;
  readonly createdAt: Date;
  readonly invitedBy: UserId | null;
}

/** The terms an admin (or operator) invites with, before they are checked. */
export interface InvitationTerms {
  readonly email: string;
  readonly role: Role;
  readonly venueScope: VenueScope;
  readonly locale: Locale;
}

export type TermsProblem = "invalid_email" | "scope_not_allowed" | "no_venues";

/**
 * Checks and normalizes invitation terms: a plausible address, an admin
 * always with every venue, a selected scope with at least one venue.
 */
export function checkInvitationTerms(
  terms: InvitationTerms,
):
  | { readonly ok: true; readonly terms: InvitationTerms }
  | { readonly ok: false; readonly problem: TermsProblem } {
  const email = normalizeEmail(terms.email);
  if (!isEmail(email)) return { ok: false, problem: "invalid_email" };
  if (!isScopeAllowed(terms.role, terms.venueScope)) {
    return { ok: false, problem: "scope_not_allowed" };
  }
  if (
    terms.venueScope.kind === "selected" &&
    terms.venueScope.venueIds.size === 0
  ) {
    return { ok: false, problem: "no_venues" };
  }
  return { ok: true, terms: { ...terms, email } };
}

export function invitationState(
  invitation: Pick<Invitation, "status" | "expiresAt">,
  now: Date,
): InvitationState {
  if (invitation.status === "pending" && now >= invitation.expiresAt) {
    return "expired";
  }
  return invitation.status;
}

/** The actions on an invitation. */
export type InvitationAction = "accept" | "resend" | "revoke";

/**
 * Why an action isn't allowed: the invitation has `expired`, or it is
 * `closed` (accepted or revoked). An expired invitation can still be resent
 * or revoked; only acceptance needs it unexpired.
 */
export type TransitionProblem = "expired" | "closed";

const NEXT_STATUS: Readonly<Record<InvitationAction, InvitationStatus>> = {
  accept: "accepted",
  resend: "pending",
  revoke: "revoked",
};

/** The state machine: `pending` → `accepted` | `revoked`; resend keeps it `pending`. */
export function transition(
  invitation: Pick<Invitation, "status" | "expiresAt">,
  action: InvitationAction,
  now: Date,
):
  | { readonly ok: true; readonly status: InvitationStatus }
  | { readonly ok: false; readonly problem: TransitionProblem } {
  const state = invitationState(invitation, now);
  if (state === "accepted" || state === "revoked") {
    return { ok: false, problem: "closed" };
  }
  if (state === "expired" && action === "accept") {
    return { ok: false, problem: "expired" };
  }
  return { ok: true, status: NEXT_STATUS[action] };
}
