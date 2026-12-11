import type { PlatformAuditActor } from "@/core/audit/audit-entry";
import type { Locale } from "@/core/i18n/locale";
import type { LocalizedText } from "@/core/i18n/localized-text";
import type { OrgId, VenueId } from "@/core/tenancy/ids";
import type { RetentionDays } from "@/core/tenancy/retention";
import type { Organization, RecordStatus, Venue } from "@/core/tenancy/venue";

import type { PlatformAuditLog } from "./audit-log";
import type { EventOutbox } from "./event-outbox";
import type { InvitationScope } from "./invitation-scope";

/** One organization in the operator's list. */
export interface OrganizationSummary {
  readonly id: OrgId;
  readonly name: string;
  readonly status: RecordStatus;
  readonly venueCount: number;
  /** Active memberships. */
  readonly memberCount: number;
  readonly createdAt: Date;
}

/** An organization as the operator manages it. */
export interface PlatformOrganization extends Organization {
  readonly retentionDays: RetentionDays;
  readonly createdAt: Date;
}

/** A venue the operator adds; every other setting takes its default. */
export interface NewVenue {
  readonly orgId: OrgId;
  readonly slug: string;
  readonly name: LocalizedText;
  readonly timezone: string;
  readonly defaultLocale: Locale;
}

/** Every organization (ADR-0022): the platform role sees across tenants. */
export interface PlatformOrganizationRepository {
  /** Ordered by name. */
  list(): Promise<OrganizationSummary[]>;
  /** `lock` takes a row lock until the transaction ends. */
  get(
    orgId: OrgId,
    options?: { lock?: boolean },
  ): Promise<PlatformOrganization | null>;
  /** Active memberships of the organization. */
  memberCount(orgId: OrgId): Promise<number>;
  create(name: string): Promise<OrgId>;
  setStatus(orgId: OrgId, status: RecordStatus): Promise<void>;
  setRetentionDays(orgId: OrgId, days: RetentionDays): Promise<void>;
}

/** Venues of any organization; every call names the organization. */
export interface PlatformVenueRepository {
  /** Ordered by slug. */
  list(orgId: OrgId): Promise<Venue[]>;
  /** Null for an unknown venue or another organization's. */
  get(
    orgId: OrgId,
    venueId: VenueId,
    options?: { lock?: boolean },
  ): Promise<Venue | null>;
  /** Slugs are unique across all tenants. */
  slugTaken(slug: string): Promise<boolean>;
  /** Throws `VenueSlugTakenError` when another transaction took the slug first. */
  create(venue: NewVenue): Promise<VenueId>;
  setStatus(
    orgId: OrgId,
    venueId: VenueId,
    status: RecordStatus,
  ): Promise<void>;
}

/** What an operator use case gets inside one platform transaction. */
export interface PlatformTransactionContext {
  readonly outbox: EventOutbox;
  /** The audit log, recording entries by the transaction's actor (ADR-0035). */
  readonly audit: PlatformAuditLog;
  readonly organizations: PlatformOrganizationRepository;
  readonly venues: PlatformVenueRepository;
  /**
   * One organization's invitations for the shared invitation core
   * (F-PLATFORM-CONSOLE decision 5): every repository filters by `orgId`,
   * and its audit entries name `orgId`, by this transaction's actor.
   */
  scope(orgId: OrgId): InvitationScope;
}

/**
 * Runs operator work in one transaction across all tenants (ADR-0022). Only
 * `src/application/platform/` and `src/server/` may import this port
 * (dependency-cruiser), so cross-tenant access stays in the platform module.
 */
export interface PlatformUnitOfWork {
  /**
   * Work by `actor`, an operator or a system job. `fn` must record at least
   * one audit entry, reads of tenant data included; otherwise the work rolls
   * back with `UnauditedPlatformWorkError` (ADR-0035). An operator who
   * isn't a platform admin is refused with `NotAPlatformAdminError` before
   * `fn` runs (ADR-0039).
   */
  run<T>(
    actor: PlatformAuditActor,
    fn: (ctx: PlatformTransactionContext) => Promise<T>,
  ): Promise<T>;
}
