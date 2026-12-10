import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  jsonb,
  pgPolicy,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { app } from "./app";
import { organizations } from "./organizations";
import { appPlatform, appTenant, currentOrgId, currentUserId } from "./roles";

export const auditActorKind = app.enum("audit_actor_kind", [
  "member",
  "operator",
  "system",
]);

/**
 * The audit log (ADR-0034, ADR-0035): one row per admin or operator action,
 * written in the action's transaction. Append-only: no API role has update
 * or delete, and a trigger (hand-written in `0004`) refuses update, delete
 * and truncate for every role, the owner included.
 * - `app_tenant` inserts member entries for its own organization and the
 *   transaction's user only, and reads nothing;
 * - `app_platform` inserts operator and system entries and reads all.
 * No PII: the actor is a user ID or a job name, the payload holds IDs,
 * enums, numbers and booleans.
 */
export const auditEvents = app
  .table(
    "audit_events",
    {
      id: bigint("id", { mode: "number" })
        .primaryKey()
        .generatedAlwaysAsIdentity(),
      // Null for a platform-wide action.
      orgId: uuid("org_id").references(() => organizations.id),
      actorKind: auditActorKind("actor_kind").notNull(),
      // No foreign key: an entry outlives the account.
      actorUserId: uuid("actor_user_id"),
      actorJob: text("actor_job"),
      action: text("action").notNull(),
      targetType: text("target_type").notNull(),
      targetId: uuid("target_id"),
      payload: jsonb("payload")
        .notNull()
        .default(sql`'{}'::jsonb`),
      occurredAt: timestamp("occurred_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      index("audit_events_org_occurred_idx").on(
        table.orgId,
        table.occurredAt.desc(),
      ),
      check(
        "audit_events_actor",
        sql`(${table.actorKind} in ('member', 'operator') and ${table.actorUserId} is not null and ${table.actorJob} is null)
            or (${table.actorKind} = 'system' and ${table.actorUserId} is null and ${table.actorJob} is not null)`,
      ),
      check(
        "audit_events_member_org",
        sql`${table.actorKind} <> 'member' or ${table.orgId} is not null`,
      ),
      check(
        "audit_events_action_format",
        sql`${table.action} ~ '^[a-z_]+(\\.[a-z_]+){2}$'`,
      ),
      pgPolicy("audit_events_tenant_insert", {
        for: "insert",
        to: appTenant,
        withCheck: sql`${table.orgId} = ${currentOrgId}
                       and ${table.actorKind} = 'member'
                       and ${table.actorUserId} = ${currentUserId}`,
      }),
      pgPolicy("audit_events_platform_insert", {
        for: "insert",
        to: appPlatform,
        withCheck: sql`${table.actorKind} in ('operator', 'system')`,
      }),
      pgPolicy("audit_events_platform_select", {
        for: "select",
        to: appPlatform,
        using: sql`true`,
      }),
    ],
  )
  .enableRLS();
