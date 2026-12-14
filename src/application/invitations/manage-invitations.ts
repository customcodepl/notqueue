import type { UserId } from "@/core/auth/identity";
import type {
  InvitationId,
  InvitationTerms,
} from "@/core/invitations/invitation";
import type { OrgId } from "@/core/tenancy/ids";

import { requirePermission } from "../authz/require-permission";
import type { AuthAdmin } from "../ports/auth-admin";
import type { TenantUnitOfWork } from "../ports/tenant-unit-of-work";
import {
  createInScope,
  listInScope,
  prepareInvitation,
  resendInScope,
  revokeInScope,
  type InvitationCoreDeps,
  type InviteUrl,
} from "./invitation-core";
import type { InvitationView } from "./view";

// Inviting, listing, resending and revoking, by a member with
// `staff.manage` (F-AUTH-INVITES, ADR-0036). The rules live in the shared
// invitation core; the member's tenant transaction is its scope. The email
// is sent as the last step of the transaction (ADR-0037): if sending fails,
// nothing is kept.

export type { InviteUrl } from "./invitation-core";

export interface InvitationDeps extends InvitationCoreDeps {
  readonly tenants: TenantUnitOfWork;
  readonly admin: AuthAdmin;
}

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

export function createInvitation(deps: InvitationDeps): CreateInvitation {
  return async (userId, orgId, { inviteUrl, ...input }) => {
    // Who may invite is checked before the auth provider is asked about the
    // address (a network call, outside any transaction), and again below.
    await deps.tenants.runAs(userId, orgId, (ctx) => {
      requirePermission(ctx.actor, "staff.manage");
      return Promise.resolve();
    });
    const prepared = await prepareInvitation(deps.admin, input);
    return deps.tenants.runAs(userId, orgId, (ctx) => {
      requirePermission(ctx.actor, "staff.manage");
      return createInScope(deps, ctx, prepared, userId, inviteUrl);
    });
  };
}

export function listInvitations(deps: {
  tenants: TenantUnitOfWork;
}): ListInvitations {
  return (userId, orgId) =>
    deps.tenants.runAs(userId, orgId, (ctx) => {
      requirePermission(ctx.actor, "staff.manage");
      return listInScope(ctx);
    });
}

export function resendInvitation(deps: InvitationDeps): ResendInvitation {
  return (userId, orgId, invitationId, inviteUrl) =>
    deps.tenants.runAs(userId, orgId, (ctx) => {
      requirePermission(ctx.actor, "staff.manage");
      return resendInScope(deps, ctx, invitationId, inviteUrl);
    });
}

export function revokeInvitation(deps: {
  tenants: TenantUnitOfWork;
}): RevokeInvitation {
  return (userId, orgId, invitationId) =>
    deps.tenants.runAs(userId, orgId, (ctx) => {
      requirePermission(ctx.actor, "staff.manage");
      return revokeInScope(ctx, invitationId);
    });
}
