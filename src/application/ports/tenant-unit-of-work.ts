import type { UserId } from "@/core/auth/identity";
import type { Actor } from "@/core/authz/authorize";
import type { OrgId, VenueId } from "@/core/tenancy/ids";
import type { Organization, Venue } from "@/core/tenancy/venue";

import type { AuditLog } from "./audit-log";
import type { EventOutbox } from "./event-outbox";

/** The transaction's own organization; RLS hides every other one. */
export interface OrganizationRepository {
  get(): Promise<Organization | null>;
}

/** The transaction's organization's venues, ordered by slug. */
export interface VenueRepository {
  list(): Promise<Venue[]>;
  /** Null for an unknown venue or another organization's. */
  get(venueId: VenueId): Promise<Venue | null>;
}

/** What a use case gets inside one tenant transaction. Repositories are added by the features that need them. */
export interface TenantTransactionContext {
  readonly orgId: OrgId;
  readonly outbox: EventOutbox;
  readonly organization: OrganizationRepository;
  readonly venues: VenueRepository;
}

/** A tenant transaction on behalf of a signed-in member (ADR-0032). */
export interface ActorTransactionContext extends TenantTransactionContext {
  /** The member, from their active membership read in this transaction. */
  readonly actor: Actor;
  /** The audit log, recording entries by this member (ADR-0034). */
  readonly audit: AuditLog;
}

/**
 * Runs a use case's work in one transaction scoped to a tenant (ADR-0022):
 * everything in `fn` commits or rolls back together, and only `orgId`'s rows
 * are visible.
 */
export interface TenantUnitOfWork {
  /** Work without a signed-in user (public and system flows). */
  run<T>(
    orgId: OrgId,
    fn: (ctx: TenantTransactionContext) => Promise<T>,
  ): Promise<T>;

  /**
   * Work on behalf of `userId` (ADR-0032): reads the user's active
   * membership in `orgId` first and throws `NotAMemberError` without one,
   * before `fn` runs. Use cases then check `ctx.actor` with
   * `requirePermission`.
   */
  runAs<T>(
    userId: UserId,
    orgId: OrgId,
    fn: (ctx: ActorTransactionContext) => Promise<T>,
  ): Promise<T>;
}
