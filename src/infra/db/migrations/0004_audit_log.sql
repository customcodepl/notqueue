CREATE TYPE "app"."audit_actor_kind" AS ENUM('member', 'operator', 'system');--> statement-breakpoint
CREATE TABLE "app"."audit_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "app"."audit_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"org_id" uuid,
	"actor_kind" "app"."audit_actor_kind" NOT NULL,
	"actor_user_id" uuid,
	"actor_job" text,
	"action" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" uuid,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_events_actor" CHECK (("app"."audit_events"."actor_kind" in ('member', 'operator') and "app"."audit_events"."actor_user_id" is not null and "app"."audit_events"."actor_job" is null)
            or ("app"."audit_events"."actor_kind" = 'system' and "app"."audit_events"."actor_user_id" is null and "app"."audit_events"."actor_job" is not null)),
	CONSTRAINT "audit_events_member_org" CHECK ("app"."audit_events"."actor_kind" <> 'member' or "app"."audit_events"."org_id" is not null),
	CONSTRAINT "audit_events_action_format" CHECK ("app"."audit_events"."action" ~ '^[a-z_]+(\.[a-z_]+){2}$')
);
--> statement-breakpoint
ALTER TABLE "app"."audit_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app"."audit_events" ADD CONSTRAINT "audit_events_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "app"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_events_org_occurred_idx" ON "app"."audit_events" USING btree ("org_id","occurred_at" DESC NULLS LAST);--> statement-breakpoint
CREATE POLICY "audit_events_tenant_insert" ON "app"."audit_events" AS PERMISSIVE FOR INSERT TO "app_tenant" WITH CHECK ("app"."audit_events"."org_id" = app.current_org_id()
                       and "app"."audit_events"."actor_kind" = 'member'
                       and "app"."audit_events"."actor_user_id" = app.current_user_id());--> statement-breakpoint
CREATE POLICY "audit_events_platform_insert" ON "app"."audit_events" AS PERMISSIVE FOR INSERT TO "app_platform" WITH CHECK ("app"."audit_events"."actor_kind" in ('operator', 'system'));--> statement-breakpoint
CREATE POLICY "audit_events_platform_select" ON "app"."audit_events" AS PERMISSIVE FOR SELECT TO "app_platform" USING (true);--> statement-breakpoint
-- Hand-written, after the generated part: RLS also applies to the owner
-- outside migrations; least-privilege grants (no update or delete for any
-- role); append-only for every role, the owner included (ADR-0034).
ALTER TABLE "app"."audit_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT INSERT ON "app"."audit_events" TO app_tenant;--> statement-breakpoint
GRANT INSERT, SELECT ON "app"."audit_events" TO app_platform;--> statement-breakpoint
CREATE FUNCTION "app"."audit_events_append_only"() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'app.audit_events is append-only' USING ERRCODE = '42501';
END
$$;--> statement-breakpoint
CREATE TRIGGER audit_events_no_update_delete BEFORE UPDATE OR DELETE ON "app"."audit_events"
  FOR EACH ROW EXECUTE FUNCTION "app"."audit_events_append_only"();--> statement-breakpoint
CREATE TRIGGER audit_events_no_truncate BEFORE TRUNCATE ON "app"."audit_events"
  FOR EACH STATEMENT EXECUTE FUNCTION "app"."audit_events_append_only"();
