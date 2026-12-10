import { sql } from "drizzle-orm";
import {
  check,
  integer,
  pgPolicy,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { app } from "./app";
import {
  appPlatform,
  appTenant,
  appUser,
  currentOrgId,
  currentUserId,
} from "./roles";

export const recordStatus = app.enum("record_status", ["active", "suspended"]);

/** The tenant root. A tenant sees only its own row (ADR-0005, ADR-0022). */
export const organizations = app
  .table(
    "organizations",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      name: text("name").notNull(),
      status: recordStatus("status").notNull().default("active"),
      // Days before customer PII is anonymized (F-GDPR-DATA), set by the
      // operator (F-PLATFORM-CONSOLE decision 3, ROADMAP question 7).
      retentionDays: integer("retention_days").notNull().default(30),
      createdAt: timestamp("created_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
      // Set by a trigger on update.
      updatedAt: timestamp("updated_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      check("organizations_name_not_blank", sql`btrim(${table.name}) <> ''`),
      check(
        "organizations_retention_days_range",
        sql`${table.retentionDays} between 1 and 365`,
      ),
      pgPolicy("organizations_tenant", {
        for: "select",
        to: appTenant,
        using: sql`${table.id} = ${currentOrgId}`,
      }),
      // A signed-in user's organizations, through their active memberships (ADR-0032).
      pgPolicy("organizations_member", {
        for: "select",
        to: appUser,
        using: sql`exists (select 1 from app.memberships m
                   where m.org_id = ${table.id}
                     and m.user_id = ${currentUserId}
                     and m.status = 'active')`,
      }),
      pgPolicy("organizations_platform", {
        for: "all",
        to: appPlatform,
        using: sql`true`,
        withCheck: sql`true`,
      }),
    ],
  )
  .enableRLS();
