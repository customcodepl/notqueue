import type { AuthIdentity } from "@/core/auth/identity";
import { checkPassword } from "@/core/auth/password-policy";
import type { Role } from "@/core/authz/role";
import type { LocalizedText } from "@/core/i18n/localized-text";
import { normalizeEmail } from "@/core/auth/email";
import { transition, type Invitation } from "@/core/invitations/invitation";
import {
  hashInvitationToken,
  type InvitationToken,
} from "@/core/invitations/token";
import type { OrgId } from "@/core/tenancy/ids";

import { OrganizationSuspendedError } from "../authz/errors";
import type { SignInWithPassword } from "../auth/sign-in";
import type { AuthAdmin } from "../ports/auth-admin";
import type { AuthSession } from "../ports/auth-provider";
import type {
  TenantTransactionContext,
  TenantUnitOfWork,
} from "../ports/tenant-unit-of-work";
import {
  AccountExistsError,
  AlreadyMemberError,
  InvalidInvitationError,
  InvitationClosedError,
  InvitationEmailMismatchError,
  InvitationExpiredError,
  InvitationNotFoundError,
  SignInRequiredError,
  WeakPasswordError,
} from "./errors";
import {
  invitationAudit,
  invitationEvent,
  membershipCreatedEvent,
} from "./records";

// The public side of an invitation (ADR-0036): whoever holds the token sees
// what it offers and accepts it. Addressed by organization, so every lookup
// runs in that tenant's transaction.

export interface InvitationPreview {
  readonly organizationName: string;
  readonly role: Role;
  readonly venueNames: readonly LocalizedText[];
  /** PII: the token holder's own address. */
  readonly email: string;
  readonly accountExists: boolean;
  readonly expiresAt: Date;
  readonly now: Date;
}

export type PreviewInvitation = (
  orgId: OrgId,
  token: InvitationToken,
) => Promise<InvitationPreview>;

export interface AcceptInvitationInput {
  readonly orgId: OrgId;
  readonly token: InvitationToken;
  /** The signed-in caller, or null. */
  readonly identity: AuthIdentity | null;
  /** For a new account, when nobody is signed in. Never logged. */
  readonly password?: string;
}

export type AcceptInvitation = (
  input: AcceptInvitationInput,
) => Promise<{ orgId: OrgId; session: AuthSession | null }>;

/**
 * The invitation behind the token, if it can still be accepted: not expired,
 * closed, or in a suspended organization (ADR-0041). Only a valid token
 * learns that the organization is suspended.
 */
async function acceptable(
  ctx: TenantTransactionContext,
  token: InvitationToken,
  options: { lock?: boolean } = {},
): Promise<{ invitation: Invitation; now: Date }> {
  const invitation = await ctx.invitations.findByTokenHash(
    hashInvitationToken(token),
    options,
  );
  if (!invitation) throw new InvitationNotFoundError();
  const now = await ctx.invitations.now();
  const result = transition(invitation, "accept", now);
  if (!result.ok) {
    throw result.problem === "expired"
      ? new InvitationExpiredError()
      : new InvitationClosedError();
  }
  const organization = await ctx.organization.get();
  if (organization?.status === "suspended") {
    throw new OrganizationSuspendedError();
  }
  return { invitation, now };
}

export function previewInvitation(deps: {
  tenants: TenantUnitOfWork;
  admin: AuthAdmin;
}): PreviewInvitation {
  return async (orgId, token) => {
    const preview = await deps.tenants.run(orgId, async (ctx) => {
      const { invitation, now } = await acceptable(ctx, token);
      const organization = await ctx.organization.get();
      if (!organization) throw new InvitationNotFoundError();
      const venueNames: LocalizedText[] = [];
      if (invitation.venueScope.kind === "selected") {
        for (const venue of await ctx.venues.list()) {
          if (invitation.venueScope.venueIds.has(venue.id)) {
            venueNames.push(venue.name);
          }
        }
      }
      return {
        organizationName: organization.name,
        role: invitation.role,
        venueNames,
        email: invitation.email,
        expiresAt: invitation.expiresAt,
        now,
      };
    });
    const accountExists =
      (await deps.admin.findUserIdByEmail(preview.email)) !== null;
    return { ...preview, accountExists };
  };
}

export function acceptInvitation(deps: {
  tenants: TenantUnitOfWork;
  admin: AuthAdmin;
  signIn: SignInWithPassword;
}): AcceptInvitation {
  return async ({ orgId, token, identity, password }) => {
    const { invitation } = await deps.tenants.run(orgId, (ctx) =>
      acceptable(ctx, token),
    );

    // Who accepts: the signed-in invitee, or a new account for the address.
    let userId;
    let created = false;
    if (identity) {
      if (normalizeEmail(identity.email) !== invitation.email) {
        throw new InvitationEmailMismatchError();
      }
      userId = identity.userId;
    } else {
      if (await deps.admin.findUserIdByEmail(invitation.email)) {
        throw new SignInRequiredError();
      }
      if (!password) throw new InvalidInvitationError("password_required");
      const problem = checkPassword(password);
      if (problem) throw new WeakPasswordError(problem);
      const result = await deps.admin.createConfirmedUser(
        invitation.email,
        password,
      );
      if (!result.ok) {
        throw result.reason === "weak_password"
          ? new WeakPasswordError("weak_password")
          : new AccountExistsError();
      }
      userId = result.userId;
      created = true;
    }

    const acceptedBy = userId;
    await deps.tenants.runAsInvitee(acceptedBy, orgId, async (ctx) => {
      // Again under a row lock: two acceptances of one link make one member.
      const { invitation: locked } = await acceptable(ctx, token, {
        lock: true,
      });
      if (await ctx.memberships.findByUser(acceptedBy)) {
        throw new AlreadyMemberError();
      }
      const membershipId = await ctx.memberships.create({
        userId: acceptedBy,
        role: locked.role,
        venueScope: locked.venueScope,
      });
      await ctx.invitations.markAccepted(locked.id, {
        userId: acceptedBy,
        membershipId,
      });
      await ctx.audit.record(
        invitationAudit(locked, "accepted", { membershipId }),
      );
      await ctx.outbox.append(invitationEvent(locked, "accepted"));
      await ctx.outbox.append(membershipCreatedEvent(locked, membershipId));
    });

    if (!created || !password) return { orgId, session: null };
    // The new account signs in at once; the sign-in creates its profile.
    const signedIn = await deps.signIn(invitation.email, password);
    return { orgId, session: signedIn.ok ? signedIn.session : null };
  };
}
