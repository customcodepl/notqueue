import { sql } from "drizzle-orm";
import { pgPolicy, timestamp, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "drizzle-orm/supabase";

import { app } from "./app";
import { appPlatform, appUser, currentUserId } from "./roles";

/**
 * The platform operators, one row per user (ADR-0039). A user table, not a
 * tenant table. No API role writes it: the product owner adds and removes
 * rows in SQL. `PlatformUnitOfWork.run` checks an operator actor against it.
 */
export const platformAdmins = app
  .table(
    "platform_admins",
    {
      userId: uuid("user_id")
        .primaryKey()
        .references(() => authUsers.id, { onDelete: "cascade" }),
      createdAt: timestamp("created_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      // `/me` reports `isOperator` from the user's own row.
      pgPolicy("platform_admins_own", {
        for: "select",
        to: appUser,
        using: sql`${table.userId} = ${currentUserId}`,
      }),
      // The operator check in the platform transaction.
      pgPolicy("platform_admins_platform", {
        for: "select",
        to: appPlatform,
        using: sql`true`,
      }),
    ],
  )
  .enableRLS();
