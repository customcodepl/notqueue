import type { UserId } from "@/core/auth/identity";
import { ALL_VENUES } from "@/core/authz/venue-scope";
import { checkInvitationTerms } from "@/core/invitations/invitation";
import type { Locale } from "@/core/i18n/locale";
import type { OrgId, VenueId } from "@/core/tenancy/ids";
import { checkName } from "@/core/tenancy/organization";

import {
  createInScope,
  prepareInvitation,
  type InvitationCoreDeps,
  type InviteUrl,
} from "../invitations/invitation-core";
import type { InvitationView } from "../invitations/view";
import type { AuthAdmin } from "../ports/auth-admin";
import type { PlatformUnitOfWork } from "../ports/platform-unit-of-work";
import { InvalidTenantError, VenueSlugTakenError } from "./errors";
import {
  organizationAudit,
  organizationEvent,
  venueAudit,
  venueEvent,
} from "./records";
import { checkVenueInput, type VenueInput } from "./venue-input";

export interface PlatformDeps extends InvitationCoreDeps {
  readonly platform: PlatformUnitOfWork;
  readonly admin: AuthAdmin;
}

export interface CreateTenantInput {
  readonly name: string;
  readonly venue: VenueInput;
  readonly admin: { readonly email: string; readonly locale: Locale };
  readonly inviteUrl: InviteUrl;
}

export interface CreatedTenant {
  readonly orgId: OrgId;
  readonly venueId: VenueId;
  readonly invitation: InvitationView;
}

export type CreateTenant = (
  operatorId: UserId,
  input: CreateTenantInput,
) => Promise<CreatedTenant>;

/**
 * The organization, its first venue and the invitation of its first admin,
 * in one platform transaction (F-PLATFORM-CONSOLE decision 7). The email is
 * sent last (ADR-0037): a taken slug or a failed email leaves nothing.
 */
export function createTenant(deps: PlatformDeps): CreateTenant {
  return async (operatorId, input) => {
    const errors: InvalidTenantError["errors"][number][] = [];
    const name = checkName(input.name);
    if (!name.ok) errors.push({ field: "name", problem: name.problem });
    const venue = checkVenueInput(input.venue, errors);
    const terms = {
      email: input.admin.email,
      role: "admin" as const,
      venueScope: ALL_VENUES,
      locale: input.admin.locale,
    };
    if (!checkInvitationTerms(terms).ok) {
      errors.push({ field: "admin.email", problem: "invalid_email" });
    }
    if (!name.ok || !venue || errors.length > 0) {
      throw new InvalidTenantError(errors);
    }
    // Outside the transaction: a network call to the auth provider.
    const prepared = await prepareInvitation(deps.admin, terms);

    return deps.platform.run(
      { kind: "operator", userId: operatorId },
      async (ctx) => {
        if (await ctx.venues.slugTaken(venue.slug)) {
          throw new VenueSlugTakenError();
        }
        const orgId = await ctx.organizations.create(name.name);
        await ctx.audit.record(organizationAudit(orgId, "created"));
        await ctx.outbox.append(organizationEvent(orgId, "created"));
        const venueId = await ctx.venues.create({ ...venue, orgId });
        await ctx.audit.record(venueAudit(orgId, venueId, "created"));
        await ctx.outbox.append(venueEvent(orgId, venueId, "created"));
        const invitation = await createInScope(
          deps,
          ctx.scope(orgId),
          prepared,
          operatorId,
          input.inviteUrl,
        );
        return { orgId, venueId, invitation };
      },
    );
  };
}
