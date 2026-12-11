import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgPolicy,
  primaryKey,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";

import { app } from "./app";
import { organizations } from "./organizations";
import {
  appPlatform,
  appTenant,
  appUser,
  currentOrgId,
  currentUserId,
} from "./roles";
import { venues } from "./venues";

export const memberRole = app.enum("member_role", ["admin", "staff"]);
export const venueScope = app.enum("venue_scope", ["all", "selected"]);
export const membershipStatus = app.enum("membership_status", [
  "active",
  "disabled",
]);

/**
 * A user's membership in one organization (ADR-0032): role, venue scope and
 * status. A tenant table that also holds the user, so `app_tenant` reads it
 * by organization and `app_user` reads its own rows.
 */
export const memberships = app
  .table(
    "memberships",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      orgId: uuid("org_id")
        .notNull()
        .references(() => organizations.id),
      userId: uuid("user_id")
        .notNull()
        .references(() => authUsers.id, { onDelete: "cascade" }),
      role: memberRole("role").notNull(),
      venueScope: venueScope("venue_scope").notNull().default("all"),
      status: membershipStatus("status").notNull().default("active"),
      createdAt: timestamp("created_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
      // Set by a trigger on update.
      updatedAt: timestamp("updated_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      unique("memberships_org_id_user_id_key").on(table.orgId, table.userId),
      // Target of the composite FK from membership_venues.
      unique("memberships_org_id_id_key").on(table.orgId, table.id),
      index("memberships_user_id_idx").on(table.userId),
      check(
        "memberships_admin_all_venues",
        sql`${table.role} <> 'admin' or ${table.venueScope} = 'all'`,
      ),
      pgPolicy("memberships_tenant", {
        for: "select",
        to: appTenant,
        using: sql`${table.orgId} = ${currentOrgId}`,
      }),
      // Accepting an invitation (F-AUTH-INVITES).
      pgPolicy("memberships_tenant_insert", {
        for: "insert",
        to: appTenant,
        withCheck: sql`${table.orgId} = ${currentOrgId}`,
      }),
      pgPolicy("memberships_own", {
        for: "select",
        to: appUser,
        using: sql`${table.userId} = ${currentUserId}`,
      }),
      // Member counts and the "already a member" check of operator
      // invitations (F-PLATFORM-CONSOLE).
      pgPolicy("memberships_platform", {
        for: "select",
        to: appPlatform,
        using: sql`true`,
      }),
    ],
  )
  .enableRLS();

/**
 * The venues of a membership with `venue_scope = 'selected'`. Both foreign
 * keys carry `org_id`, so a membership can't point at another tenant's venue.
 */
export const membershipVenues = app
  .table(
    "membership_venues",
    {
      orgId: uuid("org_id").notNull(),
      membershipId: uuid("membership_id").notNull(),
      venueId: uuid("venue_id").notNull(),
    },
    (table) => [
      primaryKey({ columns: [table.membershipId, table.venueId] }),
      foreignKey({
        name: "membership_venues_membership_fk",
        columns: [table.orgId, table.membershipId],
        foreignColumns: [memberships.orgId, memberships.id],
      }).onDelete("cascade"),
      foreignKey({
        name: "membership_venues_venue_fk",
        columns: [table.orgId, table.venueId],
        foreignColumns: [venues.orgId, venues.id],
      }),
      index("membership_venues_venue_idx").on(table.orgId, table.venueId),
      pgPolicy("membership_venues_tenant", {
        for: "select",
        to: appTenant,
        using: sql`${table.orgId} = ${currentOrgId}`,
      }),
      pgPolicy("membership_venues_tenant_insert", {
        for: "insert",
        to: appTenant,
        withCheck: sql`${table.orgId} = ${currentOrgId}`,
      }),
      pgPolicy("membership_venues_own", {
        for: "select",
        to: appUser,
        using: sql`exists (select 1 from app.memberships m
                   where m.id = ${table.membershipId}
                     and m.user_id = ${currentUserId})`,
      }),
    ],
  )
  .enableRLS();
