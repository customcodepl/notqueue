import { sql } from "drizzle-orm";
import { check, pgPolicy, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";

import { app } from "./app";
import { appUser, currentUserId } from "./roles";

/**
 * One profile per staff member, across organizations (ADR-0030). A user
 * table, not a tenant table: no `org_id`; RLS limits it to its owner.
 */
export const profiles = app
  .table(
    "profiles",
    {
      userId: uuid("user_id")
        .primaryKey()
        .references(() => authUsers.id, { onDelete: "cascade" }),
      displayName: text("display_name"),
      // Checked in code against the supported locales, not in SQL
      // (F-TENANT-CORE decision 5).
      locale: text("locale"),
      createdAt: timestamp("created_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
      // Set by a trigger on update.
      updatedAt: timestamp("updated_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      check(
        "profiles_display_name_length",
        sql`${table.displayName} is null or char_length(${table.displayName}) between 1 and 80`,
      ),
      pgPolicy("profiles_owner_select", {
        for: "select",
        to: appUser,
        using: sql`${table.userId} = ${currentUserId}`,
      }),
      pgPolicy("profiles_owner_insert", {
        for: "insert",
        to: appUser,
        withCheck: sql`${table.userId} = ${currentUserId}`,
      }),
      pgPolicy("profiles_owner_update", {
        for: "update",
        to: appUser,
        using: sql`${table.userId} = ${currentUserId}`,
        withCheck: sql`${table.userId} = ${currentUserId}`,
      }),
    ],
  )
  .enableRLS();
