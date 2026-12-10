import type { SeededTenant } from "./tenants";

/**
 * Every tenant table in schema `app`, for the generated isolation tests.
 * A new tenant table must be added here; the catalog test fails until it
 * is (or until it is listed in NON_TENANT_TABLES with a reason).
 */
export interface TenantTable {
  readonly table: string;
  /** The column that holds the tenant: `org_id`, or `id` on the tenant root. */
  readonly tenantColumn: string;
  /** A no-op update target, to prove another tenant's rows can't be changed. */
  readonly touchColumn: string;
  /** Column values for a new row that belongs to `tenant`; `other` is the tenant attempting it. */
  readonly newRow: (
    tenant: SeededTenant,
    other: SeededTenant,
  ) => Record<string, unknown>;
}

export const TENANT_TABLES: readonly TenantTable[] = [
  {
    table: "organizations",
    tenantColumn: "id",
    touchColumn: "name",
    newRow: () => ({ name: "Intruder" }),
  },
  {
    table: "venues",
    tenantColumn: "org_id",
    touchColumn: "slug",
    newRow: (tenant) => ({
      org_id: tenant.orgId,
      slug: "intruder",
      name: JSON.stringify({ pl: "Intruz" }),
      timezone: "Europe/Warsaw",
    }),
  },
  {
    table: "outbox_events",
    tenantColumn: "org_id",
    touchColumn: "attempts",
    newRow: (tenant) => ({
      org_id: tenant.orgId,
      type: "test.event.recorded",
      aggregate_type: "venue",
      aggregate_id: tenant.venueId,
    }),
  },
  {
    table: "memberships",
    tenantColumn: "org_id",
    touchColumn: "role",
    // The other tenant's admin tries to make itself a member of `tenant`.
    newRow: (tenant, other) => ({
      org_id: tenant.orgId,
      user_id: other.adminUserId,
      role: "admin",
    }),
  },
  {
    table: "membership_venues",
    tenantColumn: "org_id",
    touchColumn: "venue_id",
    // Widens the staff member's scope to the venue outside it.
    newRow: (tenant) => ({
      org_id: tenant.orgId,
      membership_id: tenant.staffMembershipId,
      venue_id: tenant.secondVenueId,
    }),
  },
  {
    table: "audit_events",
    tenantColumn: "org_id",
    touchColumn: "action",
    // The other tenant's admin tries to write an entry into `tenant`'s log.
    newRow: (tenant, other) => ({
      org_id: tenant.orgId,
      actor_kind: "member",
      actor_user_id: other.adminUserId,
      action: "staff.invitation.created",
      target_type: "invitation",
    }),
  },
  {
    table: "invitations",
    tenantColumn: "org_id",
    touchColumn: "locale",
    // The other tenant plants an invitation into `tenant` for itself.
    newRow: (tenant) => ({
      org_id: tenant.orgId,
      email: "intruder@example.com",
      role: "admin",
      locale: "pl",
      token_hash: "\\x00",
    }),
  },
  {
    table: "invitation_venues",
    tenantColumn: "org_id",
    touchColumn: "venue_id",
    // Widens the pending invitation to the venue outside its scope.
    newRow: (tenant) => ({
      org_id: tenant.orgId,
      invitation_id: tenant.invitationId,
      venue_id: tenant.secondVenueId,
    }),
  },
];

/** Tables in `app` that hold no tenant data, each with the reason. None yet. */
export const NON_TENANT_TABLES: Readonly<Record<string, string>> = {};
