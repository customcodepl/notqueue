import type { UserId } from "@/core/auth/identity";
import type { OrgId, VenueId } from "@/core/tenancy/ids";
import { statusChange } from "@/core/tenancy/record-status";
import { isRetentionDays } from "@/core/tenancy/retention";
import type { RecordStatus, Venue } from "@/core/tenancy/venue";

import { NotFoundError } from "../authz/errors";
import { listInScope } from "../invitations/invitation-core";
import type { InvitationView } from "../invitations/view";
import type {
  OrganizationSummary,
  PlatformOrganization,
  PlatformTransactionContext,
  PlatformUnitOfWork,
} from "../ports/platform-unit-of-work";
import { InvalidTenantError, VenueSlugTakenError } from "./errors";
import {
  organizationAudit,
  organizationEvent,
  organizationsListed,
  venueAudit,
  venueEvent,
} from "./records";
import {
  asTopLevelFields,
  checkVenueInput,
  type VenueInput,
} from "./venue-input";

// The operator's organizations and venues (F-PLATFORM-CONSOLE). Every
// transaction records an audit entry, reads included (ADR-0035); setting a
// status or a retention a record already has changes nothing and is recorded
// as a view.

const operator = (userId: UserId) => ({ kind: "operator" as const, userId });

export type ListOrganizations = (
  operatorId: UserId,
) => Promise<OrganizationSummary[]>;

export function listOrganizations(deps: {
  platform: PlatformUnitOfWork;
}): ListOrganizations {
  return (operatorId) =>
    deps.platform.run(operator(operatorId), async (ctx) => {
      const organizations = await ctx.organizations.list();
      await ctx.audit.record(organizationsListed);
      return organizations;
    });
}

export interface OrganizationDetails {
  readonly organization: PlatformOrganization;
  /** Ordered by slug. */
  readonly venues: readonly Venue[];
  readonly memberCount: number;
  /** Pending invitations, expired ones included. */
  readonly invitations: readonly InvitationView[];
  /** The transaction's time, for expiry countdowns. */
  readonly now: Date;
}

export type GetOrganizationDetails = (
  operatorId: UserId,
  orgId: OrgId,
) => Promise<OrganizationDetails>;

async function requireOrganization(
  ctx: PlatformTransactionContext,
  orgId: OrgId,
  options?: { lock?: boolean },
): Promise<PlatformOrganization> {
  const organization = await ctx.organizations.get(orgId, options);
  if (!organization) throw new NotFoundError();
  return organization;
}

export function getOrganizationDetails(deps: {
  platform: PlatformUnitOfWork;
}): GetOrganizationDetails {
  return (operatorId, orgId) =>
    deps.platform.run(operator(operatorId), async (ctx) => {
      const organization = await requireOrganization(ctx, orgId);
      const { invitations, now } = await listInScope(ctx.scope(orgId));
      const details = {
        organization,
        venues: await ctx.venues.list(orgId),
        memberCount: await ctx.organizations.memberCount(orgId),
        invitations,
        now,
      };
      await ctx.audit.record(organizationAudit(orgId, "viewed"));
      return details;
    });
}

export interface OrganizationChanges {
  readonly status?: RecordStatus;
  /** Checked here: 1–365. */
  readonly retentionDays?: number;
}

export type UpdateOrganization = (
  operatorId: UserId,
  orgId: OrgId,
  changes: OrganizationChanges,
) => Promise<PlatformOrganization>;

/** Suspends or reactivates (ADR-0040) and sets retention days, in one transaction. */
export function updateOrganization(deps: {
  platform: PlatformUnitOfWork;
}): UpdateOrganization {
  return (operatorId, orgId, changes) => {
    const days = changes.retentionDays;
    if (days !== undefined && !isRetentionDays(days)) {
      return Promise.reject(
        new InvalidTenantError([
          { field: "retentionDays", problem: "out_of_range" },
        ]),
      );
    }
    return deps.platform.run(operator(operatorId), async (ctx) => {
      const before = await requireOrganization(ctx, orgId, { lock: true });
      let changed = false;
      const change =
        changes.status === undefined
          ? null
          : statusChange(before.status, changes.status);
      if (change && changes.status) {
        await ctx.organizations.setStatus(orgId, changes.status);
        await ctx.audit.record(organizationAudit(orgId, change));
        await ctx.outbox.append(organizationEvent(orgId, change));
        changed = true;
      }
      if (days !== undefined && days !== before.retentionDays) {
        await ctx.organizations.setRetentionDays(orgId, days);
        const payload = { from: before.retentionDays, to: days };
        await ctx.audit.record(
          organizationAudit(orgId, "retention_changed", payload),
        );
        await ctx.outbox.append(
          organizationEvent(orgId, "retention_changed", payload),
        );
        changed = true;
      }
      if (!changed) await ctx.audit.record(organizationAudit(orgId, "viewed"));
      return requireOrganization(ctx, orgId);
    });
  };
}

export type AddVenue = (
  operatorId: UserId,
  orgId: OrgId,
  input: VenueInput,
) => Promise<Venue>;

export function addVenue(deps: { platform: PlatformUnitOfWork }): AddVenue {
  return (operatorId, orgId, input) => {
    const errors: InvalidTenantError["errors"][number][] = [];
    const venue = checkVenueInput(input, errors);
    if (!venue) {
      return Promise.reject(new InvalidTenantError(asTopLevelFields(errors)));
    }
    return deps.platform.run(operator(operatorId), async (ctx) => {
      await requireOrganization(ctx, orgId);
      if (await ctx.venues.slugTaken(venue.slug)) {
        throw new VenueSlugTakenError();
      }
      const venueId = await ctx.venues.create({ ...venue, orgId });
      await ctx.audit.record(venueAudit(orgId, venueId, "created"));
      await ctx.outbox.append(venueEvent(orgId, venueId, "created"));
      const created = await ctx.venues.get(orgId, venueId);
      return created!;
    });
  };
}

export type SetVenueStatus = (
  operatorId: UserId,
  orgId: OrgId,
  venueId: VenueId,
  status: RecordStatus,
) => Promise<Venue>;

/** Suspends or reactivates a venue (ADR-0040). */
export function setVenueStatus(deps: {
  platform: PlatformUnitOfWork;
}): SetVenueStatus {
  return (operatorId, orgId, venueId, status) =>
    deps.platform.run(operator(operatorId), async (ctx) => {
      const before = await ctx.venues.get(orgId, venueId, { lock: true });
      if (!before) throw new NotFoundError();
      const change = statusChange(before.status, status);
      if (change) {
        await ctx.venues.setStatus(orgId, venueId, status);
        await ctx.audit.record(venueAudit(orgId, venueId, change));
        await ctx.outbox.append(venueEvent(orgId, venueId, change));
      } else {
        await ctx.audit.record(venueAudit(orgId, venueId, "viewed"));
      }
      return (await ctx.venues.get(orgId, venueId))!;
    });
}
