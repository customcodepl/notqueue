import type { UserId } from "@/core/auth/identity";
import type { Actor } from "@/core/authz/authorize";
import type { VenueScope } from "@/core/authz/venue-scope";
import type {
  Invitation,
  InvitationId,
  InvitationTerms,
} from "@/core/invitations/invitation";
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

/** The transaction's organization's invitations (ADR-0036). Hashes only, never tokens. */
export interface InvitationRepository {
  /** The transaction's time (`now()`), which expiry is compared with. */
  now(): Promise<Date>;
  /**
   * Holds the organization's invitation lock until the transaction ends.
   * Creating an invitation and reopening an expired one take it first, so
   * the pending-address check and the open-invitation cap can't race.
   */
  lockOpenInvitations(): Promise<void>;
  /** Pending invitations that haven't expired. */
  countOpen(): Promise<number>;
  /** The pending invitation (expired or not) for a normalized address. */
  findPendingByEmail(email: string): Promise<Invitation | null>;
  /** Pending invitations, expired ones included, oldest first. */
  listPending(): Promise<Invitation[]>;
  /** `lock` takes a row lock until the transaction ends. */
  get(
    id: InvitationId,
    options?: { lock?: boolean },
  ): Promise<Invitation | null>;
  findByTokenHash(
    tokenHash: Uint8Array,
    options?: { lock?: boolean },
  ): Promise<Invitation | null>;
  /** Creates a pending invitation that expires 7 days from now (set by the database). */
  create(input: {
    readonly terms: InvitationTerms;
    readonly tokenHash: Uint8Array;
    readonly invitedBy: UserId | null;
  }): Promise<Invitation>;
  /** A new token and 7 more days from now. */
  rotateToken(id: InvitationId, tokenHash: Uint8Array): Promise<Invitation>;
  markRevoked(id: InvitationId): Promise<void>;
  markAccepted(
    id: InvitationId,
    accepted: { readonly userId: UserId; readonly membershipId: string },
  ): Promise<void>;
}

/** Memberships of the transaction's organization, as invitations need them. */
export interface MembershipWriter {
  /** The user's membership in the organization, whatever its status, or null. */
  findByUser(userId: UserId): Promise<{ readonly id: string } | null>;
  /** Adds an active member; returns the membership ID. */
  create(member: {
    readonly userId: UserId;
    readonly role: Actor["role"];
    readonly venueScope: VenueScope;
  }): Promise<string>;
}

/** What a use case gets inside one tenant transaction. Repositories are added by the features that need them. */
export interface TenantTransactionContext {
  readonly orgId: OrgId;
  readonly outbox: EventOutbox;
  readonly organization: OrganizationRepository;
  readonly venues: VenueRepository;
  readonly invitations: InvitationRepository;
  readonly memberships: MembershipWriter;
}

/** A tenant transaction on behalf of a signed-in member (ADR-0032). */
export interface ActorTransactionContext extends TenantTransactionContext {
  /** The member, from their active membership read in this transaction. */
  readonly actor: Actor;
  /** The audit log, recording entries by this member (ADR-0034). */
  readonly audit: AuditLog;
}

/** A tenant transaction on behalf of a user who is accepting an invitation and isn't a member yet. */
export interface InviteeTransactionContext extends TenantTransactionContext {
  readonly userId: UserId;
  /** The audit log, recording entries by the invitee as a member (ADR-0034). */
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

  /**
   * Work on behalf of `userId` accepting an invitation to `orgId`
   * (F-AUTH-INVITES decision 5): no membership check, since the user becomes
   * a member in `fn`; the audit log records them as the acting member.
   * Only invitation acceptance uses it.
   */
  runAsInvitee<T>(
    userId: UserId,
    orgId: OrgId,
    fn: (ctx: InviteeTransactionContext) => Promise<T>,
  ): Promise<T>;
}
