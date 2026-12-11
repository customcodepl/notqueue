import type { UserId } from "@/core/auth/identity";
import { ALL_VENUES } from "@/core/authz/venue-scope";
import type { Locale } from "@/core/i18n/locale";
import type { InvitationId } from "@/core/invitations/invitation";
import type { OrgId } from "@/core/tenancy/ids";

import { NotFoundError } from "../authz/errors";
import {
  createInScope,
  prepareInvitation,
  resendInScope,
  revokeInScope,
  type InviteUrl,
} from "../invitations/invitation-core";
import type { InvitationView } from "../invitations/view";
import type { PlatformTransactionContext } from "../ports/platform-unit-of-work";
import type { PlatformDeps } from "./create-tenant";

// The operator's invitations of an organization's admins
// (F-PLATFORM-CONSOLE decision 6), through the shared invitation core in the
// organization's scope. Admins only, with every venue.

const operator = (userId: UserId) => ({ kind: "operator" as const, userId });

async function scopeOf(ctx: PlatformTransactionContext, orgId: OrgId) {
  if (!(await ctx.organizations.get(orgId))) throw new NotFoundError();
  return ctx.scope(orgId);
}

export type InviteOrganizationAdmin = (
  operatorId: UserId,
  orgId: OrgId,
  input: {
    readonly email: string;
    readonly locale: Locale;
    readonly inviteUrl: InviteUrl;
  },
) => Promise<InvitationView>;

export function inviteOrganizationAdmin(
  deps: PlatformDeps,
): InviteOrganizationAdmin {
  return async (operatorId, orgId, { email, locale, inviteUrl }) => {
    const prepared = await prepareInvitation(deps.admin, {
      email,
      role: "admin",
      venueScope: ALL_VENUES,
      locale,
    });
    return deps.platform.run(operator(operatorId), async (ctx) =>
      createInScope(
        deps,
        await scopeOf(ctx, orgId),
        prepared,
        operatorId,
        inviteUrl,
      ),
    );
  };
}

export type ResendOrganizationInvitation = (
  operatorId: UserId,
  orgId: OrgId,
  invitationId: InvitationId,
  inviteUrl: InviteUrl,
) => Promise<InvitationView>;

export function resendOrganizationInvitation(
  deps: PlatformDeps,
): ResendOrganizationInvitation {
  return (operatorId, orgId, invitationId, inviteUrl) =>
    deps.platform.run(operator(operatorId), async (ctx) =>
      resendInScope(deps, await scopeOf(ctx, orgId), invitationId, inviteUrl),
    );
}

export type RevokeOrganizationInvitation = (
  operatorId: UserId,
  orgId: OrgId,
  invitationId: InvitationId,
) => Promise<void>;

export function revokeOrganizationInvitation(deps: {
  platform: PlatformDeps["platform"];
}): RevokeOrganizationInvitation {
  return (operatorId, orgId, invitationId) =>
    deps.platform.run(operator(operatorId), async (ctx) =>
      revokeInScope(await scopeOf(ctx, orgId), invitationId),
    );
}
