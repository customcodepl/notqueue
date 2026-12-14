import type { UserId } from "@/core/auth/identity";
import type { VenueScope } from "@/core/authz/venue-scope";
import {
  checkInvitationTerms,
  invitationState,
  MAX_PENDING_INVITATIONS,
  transition,
  type Invitation,
  type InvitationId,
  type InvitationTerms,
} from "@/core/invitations/invitation";
import {
  hashInvitationToken,
  INVITATION_TOKEN_BYTES,
  invitationLinkFragment,
  invitationTokenFrom,
  type InvitationToken,
} from "@/core/invitations/token";

import { NotFoundError } from "../authz/errors";
import type { AuthAdmin } from "../ports/auth-admin";
import type { InvitationMailer } from "../ports/invitation-mailer";
import type { InvitationScope } from "../ports/invitation-scope";
import {
  AlreadyMemberError,
  InvalidInvitationError,
  InvitationClosedError,
  InvitationLimitError,
  InvitationNotFoundError,
  InvitationPendingError,
} from "./errors";
import { invitationAudit, invitationEvent } from "./records";
import { invitationView, type InvitationView } from "./view";

// The rules of creating, resending and revoking an invitation in one
// organization (ADR-0036, ADR-0037), shared by a member's use cases and the
// operator's (F-PLATFORM-CONSOLE decision 5). Callers check who may act;
// these functions run inside the caller's transaction, through its scope.

export interface InvitationCoreDeps {
  readonly mailer: InvitationMailer;
  /** Cryptographically random bytes (core never draws randomness). */
  readonly randomBytes: (size: number) => Uint8Array;
}

/** The absolute URL of the `/invite` page; the link's fragment is added here. */
export type InviteUrl = string;

/** Checked terms, and the account that already has the address, if any. */
export interface PreparedInvitation {
  readonly terms: InvitationTerms;
  readonly existingUser: UserId | null;
}

/**
 * Checks the terms and looks the address up in the auth provider. Runs
 * before the transaction: the lookup is a network call.
 */
export async function prepareInvitation(
  admin: AuthAdmin,
  input: InvitationTerms,
): Promise<PreparedInvitation> {
  const checked = checkInvitationTerms(input);
  if (!checked.ok) throw new InvalidInvitationError(checked.problem);
  const existingUser = await admin.findUserIdByEmail(checked.terms.email);
  return { terms: checked.terms, existingUser };
}

function newToken(deps: InvitationCoreDeps) {
  const token = invitationTokenFrom(deps.randomBytes(INVITATION_TOKEN_BYTES));
  return { token, tokenHash: hashInvitationToken(token) };
}

/** Sent as the last step of the transaction (ADR-0037). */
async function sendInvitation(
  deps: InvitationCoreDeps,
  scope: InvitationScope,
  invitation: Invitation,
  token: InvitationToken,
  inviteUrl: InviteUrl,
): Promise<void> {
  const organization = await scope.organization.get();
  if (!organization) throw new NotFoundError();
  await deps.mailer.send({
    to: invitation.email,
    locale: invitation.locale,
    organizationName: organization.name,
    role: invitation.role,
    link: `${inviteUrl}#${invitationLinkFragment(invitation.orgId, token)}`,
  });
}

async function checkVenues(
  scope: InvitationScope,
  venueScope: VenueScope,
): Promise<void> {
  if (venueScope.kind === "all") return;
  for (const venueId of venueScope.venueIds) {
    if (!(await scope.venues.get(venueId))) {
      throw new InvalidInvitationError("unknown_venue");
    }
  }
}

export async function createInScope(
  deps: InvitationCoreDeps,
  scope: InvitationScope,
  { terms, existingUser }: PreparedInvitation,
  invitedBy: UserId,
  inviteUrl: InviteUrl,
): Promise<InvitationView> {
  await scope.invitations.lockOpenInvitations();
  await checkVenues(scope, terms.venueScope);
  if (existingUser && (await scope.memberships.findByUser(existingUser))) {
    throw new AlreadyMemberError();
  }
  const now = await scope.invitations.now();
  const pending = await scope.invitations.findPendingByEmail(terms.email);
  if (pending) {
    if (invitationState(pending, now) !== "expired") {
      throw new InvitationPendingError();
    }
    // An expired one gives way to the new invitation.
    await scope.invitations.markRevoked(pending.id);
    await scope.audit.record(
      invitationAudit(pending, "revoked", { replaced: true }),
    );
    await scope.outbox.append(invitationEvent(pending, "revoked"));
  }
  if ((await scope.invitations.countOpen()) >= MAX_PENDING_INVITATIONS) {
    throw new InvitationLimitError();
  }

  const { token, tokenHash } = newToken(deps);
  const invitation = await scope.invitations.create({
    terms,
    tokenHash,
    invitedBy,
  });
  await scope.audit.record(invitationAudit(invitation, "created"));
  await scope.outbox.append(invitationEvent(invitation, "created"));
  await sendInvitation(deps, scope, invitation, token, inviteUrl);
  return invitationView(invitation, now);
}

/** Pending invitations, expired ones included, with the transaction's time. */
export async function listInScope(
  scope: InvitationScope,
): Promise<{ invitations: InvitationView[]; now: Date }> {
  const now = await scope.invitations.now();
  const pending = await scope.invitations.listPending();
  return {
    invitations: pending.map((invitation) => invitationView(invitation, now)),
    now,
  };
}

/** Locks the invitation and checks that `action` is allowed on it. */
async function openInvitation(
  scope: InvitationScope,
  invitationId: InvitationId,
  action: "resend" | "revoke",
): Promise<{ invitation: Invitation; now: Date }> {
  const invitation = await scope.invitations.get(invitationId, { lock: true });
  if (!invitation) throw new InvitationNotFoundError();
  const now = await scope.invitations.now();
  const result = transition(invitation, action, now);
  if (!result.ok) throw new InvitationClosedError();
  return { invitation, now };
}

export async function resendInScope(
  deps: InvitationCoreDeps,
  scope: InvitationScope,
  invitationId: InvitationId,
  inviteUrl: InviteUrl,
): Promise<InvitationView> {
  await scope.invitations.lockOpenInvitations();
  const { invitation: current, now } = await openInvitation(
    scope,
    invitationId,
    "resend",
  );
  // Resending an expired invitation opens it again: it counts towards the cap.
  if (
    invitationState(current, now) === "expired" &&
    (await scope.invitations.countOpen()) >= MAX_PENDING_INVITATIONS
  ) {
    throw new InvitationLimitError();
  }
  const { token, tokenHash } = newToken(deps);
  const invitation = await scope.invitations.rotateToken(
    invitationId,
    tokenHash,
  );
  await scope.audit.record(invitationAudit(invitation, "resent"));
  await scope.outbox.append(invitationEvent(invitation, "resent"));
  await sendInvitation(deps, scope, invitation, token, inviteUrl);
  return invitationView(invitation, now);
}

export async function revokeInScope(
  scope: InvitationScope,
  invitationId: InvitationId,
): Promise<void> {
  const { invitation } = await openInvitation(scope, invitationId, "revoke");
  await scope.invitations.markRevoked(invitationId);
  await scope.audit.record(invitationAudit(invitation, "revoked"));
  await scope.outbox.append(invitationEvent(invitation, "revoked"));
}
