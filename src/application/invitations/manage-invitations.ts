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
} from "@/core/invitations/token";
import type { OrgId } from "@/core/tenancy/ids";

import { NotFoundError } from "../authz/errors";
import { requirePermission } from "../authz/require-permission";
import type { AuthAdmin } from "../ports/auth-admin";
import type { InvitationMailer } from "../ports/invitation-mailer";
import type {
  ActorTransactionContext,
  TenantUnitOfWork,
} from "../ports/tenant-unit-of-work";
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

// Inviting, listing, resending and revoking, by a member with
// `staff.manage` (F-AUTH-INVITES, ADR-0036). The email is sent as the last
// step of the transaction (ADR-0037): if sending fails, nothing is kept.

export interface InvitationDeps {
  readonly tenants: TenantUnitOfWork;
  readonly admin: AuthAdmin;
  readonly mailer: InvitationMailer;
  /** Cryptographically random bytes (core never draws randomness). */
  readonly randomBytes: (size: number) => Uint8Array;
}

/** The absolute URL of the `/invite` page; the link's fragment is added here. */
export type InviteUrl = string;

export type CreateInvitation = (
  userId: UserId,
  orgId: OrgId,
  input: InvitationTerms & { readonly inviteUrl: InviteUrl },
) => Promise<InvitationView>;

export type ListInvitations = (
  userId: UserId,
  orgId: OrgId,
) => Promise<{ invitations: InvitationView[]; now: Date }>;

export type ResendInvitation = (
  userId: UserId,
  orgId: OrgId,
  invitationId: InvitationId,
  inviteUrl: InviteUrl,
) => Promise<InvitationView>;

export type RevokeInvitation = (
  userId: UserId,
  orgId: OrgId,
  invitationId: InvitationId,
) => Promise<void>;

function newToken(deps: InvitationDeps) {
  const token = invitationTokenFrom(deps.randomBytes(INVITATION_TOKEN_BYTES));
  return { token, tokenHash: hashInvitationToken(token) };
}

async function sendInvitation(
  deps: InvitationDeps,
  ctx: ActorTransactionContext,
  invitation: Invitation,
  token: ReturnType<typeof newToken>["token"],
  inviteUrl: InviteUrl,
): Promise<void> {
  const organization = await ctx.organization.get();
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
  ctx: ActorTransactionContext,
  scope: VenueScope,
): Promise<void> {
  if (scope.kind === "all") return;
  for (const venueId of scope.venueIds) {
    if (!(await ctx.venues.get(venueId))) {
      throw new InvalidInvitationError("unknown_venue");
    }
  }
}

export function createInvitation(deps: InvitationDeps): CreateInvitation {
  return async (userId, orgId, { inviteUrl, ...input }) => {
    const checked = checkInvitationTerms(input);
    if (!checked.ok) throw new InvalidInvitationError(checked.problem);
    const terms = checked.terms;
    // Outside the transaction: a network call to the auth provider.
    const existingUser = await deps.admin.findUserIdByEmail(terms.email);

    return deps.tenants.runAs(userId, orgId, async (ctx) => {
      requirePermission(ctx.actor, "staff.manage");
      await checkVenues(ctx, terms.venueScope);
      if (existingUser && (await ctx.memberships.findByUser(existingUser))) {
        throw new AlreadyMemberError();
      }
      const now = await ctx.invitations.now();
      const pending = await ctx.invitations.findPendingByEmail(terms.email);
      if (pending) {
        if (invitationState(pending, now) !== "expired") {
          throw new InvitationPendingError();
        }
        // An expired one gives way to the new invitation.
        await ctx.invitations.markRevoked(pending.id);
        await ctx.audit.record(
          invitationAudit(pending, "revoked", { replaced: true }),
        );
        await ctx.outbox.append(invitationEvent(pending, "revoked"));
      }
      if ((await ctx.invitations.countOpen()) >= MAX_PENDING_INVITATIONS) {
        throw new InvitationLimitError();
      }

      const { token, tokenHash } = newToken(deps);
      const invitation = await ctx.invitations.create({
        terms,
        tokenHash,
        invitedBy: userId,
      });
      await ctx.audit.record(invitationAudit(invitation, "created"));
      await ctx.outbox.append(invitationEvent(invitation, "created"));
      await sendInvitation(deps, ctx, invitation, token, inviteUrl);
      return invitationView(invitation, now);
    });
  };
}

export function listInvitations(deps: {
  tenants: TenantUnitOfWork;
}): ListInvitations {
  return (userId, orgId) =>
    deps.tenants.runAs(userId, orgId, async (ctx) => {
      requirePermission(ctx.actor, "staff.manage");
      const now = await ctx.invitations.now();
      const pending = await ctx.invitations.listPending();
      return {
        invitations: pending.map((invitation) =>
          invitationView(invitation, now),
        ),
        now,
      };
    });
}

/** Locks the invitation and checks that `action` is allowed on it. */
async function openInvitation(
  ctx: ActorTransactionContext,
  invitationId: InvitationId,
  action: "resend" | "revoke",
): Promise<{ invitation: Invitation; now: Date }> {
  requirePermission(ctx.actor, "staff.manage");
  const invitation = await ctx.invitations.get(invitationId, { lock: true });
  if (!invitation) throw new InvitationNotFoundError();
  const now = await ctx.invitations.now();
  const result = transition(invitation, action, now);
  if (!result.ok) throw new InvitationClosedError();
  return { invitation, now };
}

export function resendInvitation(deps: InvitationDeps): ResendInvitation {
  return (userId, orgId, invitationId, inviteUrl) =>
    deps.tenants.runAs(userId, orgId, async (ctx) => {
      const { now } = await openInvitation(ctx, invitationId, "resend");
      const { token, tokenHash } = newToken(deps);
      const invitation = await ctx.invitations.rotateToken(
        invitationId,
        tokenHash,
      );
      await ctx.audit.record(invitationAudit(invitation, "resent"));
      await ctx.outbox.append(invitationEvent(invitation, "resent"));
      await sendInvitation(deps, ctx, invitation, token, inviteUrl);
      return invitationView(invitation, now);
    });
}

export function revokeInvitation(deps: {
  tenants: TenantUnitOfWork;
}): RevokeInvitation {
  return (userId, orgId, invitationId) =>
    deps.tenants.runAs(userId, orgId, async (ctx) => {
      const { invitation } = await openInvitation(ctx, invitationId, "revoke");
      await ctx.invitations.markRevoked(invitationId);
      await ctx.audit.record(invitationAudit(invitation, "revoked"));
      await ctx.outbox.append(invitationEvent(invitation, "revoked"));
    });
}
