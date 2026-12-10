import { sql } from "drizzle-orm";
import {
  check,
  customType,
  foreignKey,
  index,
  pgPolicy,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";

import { app } from "./app";
import { memberRole, memberships, venueScope } from "./memberships";
import { organizations } from "./organizations";
import { appPlatform, appTenant, currentOrgId } from "./roles";
import { venues } from "./venues";

const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => "bytea",
  toDriver: (value) => Buffer.from(value),
  fromDriver: (value) => new Uint8Array(value),
});

export const invitationStatus = app.enum("invitation_status", [
  "pending",
  "accepted",
  "revoked",
]);

/**
 * An invitation to join an organization (ADR-0036). Only the token's SHA-256
 * hash is stored. "Expired" isn't a status: a pending row past `expires_at`
 * is expired. The email address is PII: F-GDPR-DATA deletes closed rows.
 */
export const invitations = app
  .table(
    "invitations",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      orgId: uuid("org_id")
        .notNull()
        .references(() => organizations.id),
      email: text("email").notNull(),
      role: memberRole("role").notNull(),
      venueScope: venueScope("venue_scope").notNull().default("all"),
      locale: text("locale").notNull(),
      tokenHash: bytea("token_hash")
        .notNull()
        .unique("invitations_token_hash_key"),
      status: invitationStatus("status").notNull().default("pending"),
      // Set by the database; a resend sets it again (ADR-0036: 7 days).
      expiresAt: timestamp("expires_at", { withTimezone: true })
        .notNull()
        .default(sql`now() + interval '7 days'`),
      invitedBy: uuid("invited_by").references(() => authUsers.id, {
        onDelete: "set null",
      }),
      acceptedBy: uuid("accepted_by").references(() => authUsers.id, {
        onDelete: "set null",
      }),
      membershipId: uuid("membership_id").references(() => memberships.id, {
        onDelete: "set null",
      }),
      acceptedAt: timestamp("accepted_at", { withTimezone: true }),
      revokedAt: timestamp("revoked_at", { withTimezone: true }),
      createdAt: timestamp("created_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
      // Set by a trigger on update.
      updatedAt: timestamp("updated_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      // Target of the composite FK from invitation_venues.
      unique("invitations_org_id_id_key").on(table.orgId, table.id),
      // One pending invitation per address and organization.
      uniqueIndex("invitations_pending_email_idx")
        .on(table.orgId, table.email)
        .where(sql`${table.status} = 'pending'`),
      check(
        "invitations_email_normalized",
        sql`${table.email} = lower(btrim(${table.email})) and length(${table.email}) <= 320`,
      ),
      check(
        "invitations_admin_all_venues",
        sql`${table.role} <> 'admin' or ${table.venueScope} = 'all'`,
      ),
      check(
        "invitations_accepted_at",
        sql`(${table.status} = 'accepted') = (${table.acceptedAt} is not null)`,
      ),
      check(
        "invitations_revoked_at",
        sql`(${table.status} = 'revoked') = (${table.revokedAt} is not null)`,
      ),
      pgPolicy("invitations_tenant_select", {
        for: "select",
        to: appTenant,
        using: sql`${table.orgId} = ${currentOrgId}`,
      }),
      pgPolicy("invitations_tenant_insert", {
        for: "insert",
        to: appTenant,
        withCheck: sql`${table.orgId} = ${currentOrgId}`,
      }),
      pgPolicy("invitations_tenant_update", {
        for: "update",
        to: appTenant,
        using: sql`${table.orgId} = ${currentOrgId}`,
        withCheck: sql`${table.orgId} = ${currentOrgId}`,
      }),
      // The operator's invitations (F-PLATFORM-CONSOLE); the per-organization
      // scope filters by org_id in code.
      pgPolicy("invitations_platform", {
        for: "all",
        to: appPlatform,
        using: sql`true`,
        withCheck: sql`true`,
      }),
    ],
  )
  .enableRLS();

/** The venues of an invitation with `venue_scope = 'selected'`, as `membership_venues`. */
export const invitationVenues = app
  .table(
    "invitation_venues",
    {
      orgId: uuid("org_id").notNull(),
      invitationId: uuid("invitation_id").notNull(),
      venueId: uuid("venue_id").notNull(),
    },
    (table) => [
      primaryKey({ columns: [table.invitationId, table.venueId] }),
      foreignKey({
        name: "invitation_venues_invitation_fk",
        columns: [table.orgId, table.invitationId],
        foreignColumns: [invitations.orgId, invitations.id],
      }).onDelete("cascade"),
      foreignKey({
        name: "invitation_venues_venue_fk",
        columns: [table.orgId, table.venueId],
        foreignColumns: [venues.orgId, venues.id],
      }),
      index("invitation_venues_venue_idx").on(table.orgId, table.venueId),
      pgPolicy("invitation_venues_tenant_select", {
        for: "select",
        to: appTenant,
        using: sql`${table.orgId} = ${currentOrgId}`,
      }),
      pgPolicy("invitation_venues_tenant_insert", {
        for: "insert",
        to: appTenant,
        withCheck: sql`${table.orgId} = ${currentOrgId}`,
      }),
      pgPolicy("invitation_venues_platform", {
        for: "all",
        to: appPlatform,
        using: sql`true`,
        withCheck: sql`true`,
      }),
    ],
  )
  .enableRLS();
