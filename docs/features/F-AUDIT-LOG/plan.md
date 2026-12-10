# F-AUDIT-LOG: Audit log

- **Stage:** 1 (Tenancy, auth & operator console)
- **Status:** done (2026-12-10); plan approved 2026-12-10
- **Depends on:** F-TENANT-CORE (done)
- **Unblocks:** F-PLATFORM-CONSOLE, F-STAFF-MGMT, F-GDPR-DATA; F-AUTH-INVITES (not a dependency, but it comes next and records invitations here)
- **ADRs:** [ADR-0005](../../adr/0005-tenant-isolation-rls.md), [ADR-0006](../../adr/0006-transactional-outbox.md), [ADR-0022](../../adr/0022-database-roles-and-tenant-scoped-transactions.md), [ADR-0032](../../adr/0032-authorization-model.md); new: [ADR-0034](../../adr/0034-append-only-audit-log-written-in-the-action-transaction.md) (decisions 1, 3 and 4), [ADR-0035](../../adr/0035-every-platform-transaction-is-audited.md) (decision 2)

## Goal
Every admin action in a tenant and every use of the operator role `app_platform` leaves an entry in an append-only audit log, written in the same transaction as the action, so the entry exists exactly when the action committed. No role used by the API can change or delete an entry, and a tenant can't see or forge another tenant's entries. Integration tests prove all three.

There is no audited action in the product yet (F-AUTH-RBAC changes memberships only in the seed), so this feature delivers the mechanism; F-AUTH-INVITES, F-PLATFORM-CONSOLE, F-STAFF-MGMT and F-GDPR-DATA record their actions with it.

## Scope
- **Core** (`src/core/audit/`):
  - `AuditEntry`: `action`, `target` (`type` + optional `id`), `payload`, and the `orgId` for platform entries.
  - `AuditActor`: `{ kind: "member", userId }`, `{ kind: "operator", userId }` or `{ kind: "system", job }`.
  - Action names are dotted, `<area>.<object>.<past-tense verb>` (e.g. `staff.membership.disabled`), checked by `parseAuditAction`. Payloads reuse the outbox's JSON type: IDs, enums, numbers and booleans, no PII.
- **Application:**
  - port `AuditLog { record(entry): Promise<void> }`, bound to one transaction and to its actor;
  - `ActorTransactionContext` gets `audit`, with the actor taken from `runAs` (a use case can't name another actor);
  - `PlatformUnitOfWork.run(actor, fn)`: takes an `operator` or `system` actor, gives `fn` an `audit` bound to it, and throws `UnauditedPlatformWorkError` (rolling back) when `fn` recorded nothing (decision 2).
  - `TenantUnitOfWork.run` (no signed-in user: public and system flows) gets no `audit`; those flows aren't admin actions.
- **Infra:** table `app.audit_events` (below), migration `0004_audit_log`, adapter `drizzleAuditLog(tx, actor)`, wiring in `src/infra/db/unit-of-work.ts` and `src/server/units-of-work.ts`; an entry in `TENANT_TABLES`.
- **Docs:** README (architecture: the audit log; the "audited" claim on `app_platform` now points here), layer READMEs, a Stage 1 demo step. ADR-0034, ADR-0035, ROADMAP question 21 and the "Activity view" row in "After 1.0" came with the plan's approval.

## Out of scope
| Item | Feature that delivers it |
|---|---|
| Recording invitations | F-AUTH-INVITES |
| Recording operator actions (organizations, venues, first admin, retention) and the platform-admin check on the operator actor | F-PLATFORM-CONSOLE |
| Recording membership changes (role, scope, disable) | F-STAFF-MGMT |
| Recording data-subject export and erasure | F-GDPR-DATA |
| Deleting old entries (retention) | F-GDPR-DATA, once ROADMAP question 21 is answered |
| A screen or endpoint to read the log | Not in v1 (decision 5); the operator reads it in the Supabase SQL editor |
| Sign-in auditing | Not planned (F-AUTH-LOGIN plan: not an admin action) |

## Affected modules
- **core:** `src/core/audit/` (types, action-name check, tests).
- **application:** `src/application/ports/audit-log.ts`; `tenant-unit-of-work.ts` and `platform-unit-of-work.ts` (contexts and `run` signature); `UnauditedPlatformWorkError`.
- **infra:** `src/infra/db/schema/audit-events.ts`, `src/infra/db/audit-log.ts`, `unit-of-work.ts`, migration, harness registry.
- **server:** `units-of-work.ts` (wiring only; no route uses the platform unit of work yet).
- **api, app, i18n:** none (no endpoint, no screen, no user-facing string).

## Data model and API changes
Migration `0004_audit_log` (generated, plus hand-written SQL at the end for grants and triggers, as in `0001`):

```sql
create type app.audit_actor_kind as enum ('member', 'operator', 'system');

create table app.audit_events (
  id            bigint generated always as identity primary key,
  org_id        uuid references app.organizations (id),   -- null: platform-wide action
  actor_kind    app.audit_actor_kind not null,
  actor_user_id uuid,                                     -- no FK: the entry outlives the account
  actor_job     text,
  action        text not null,
  target_type   text not null,
  target_id     uuid,
  payload       jsonb not null default '{}'::jsonb,
  occurred_at   timestamptz not null default now(),
  constraint audit_events_actor check (
    (actor_kind in ('member', 'operator') and actor_user_id is not null and actor_job is null)
    or (actor_kind = 'system' and actor_user_id is null and actor_job is not null)),
  constraint audit_events_member_org check (actor_kind <> 'member' or org_id is not null),
  constraint audit_events_action_format check (action ~ '^[a-z_]+(\.[a-z_]+){2}$')
);
create index audit_events_org_occurred_idx on app.audit_events (org_id, occurred_at desc);

alter table app.audit_events enable row level security;
alter table app.audit_events force row level security;

-- app_tenant: insert for its own organization, as the transaction's user only; no select.
create policy audit_tenant_insert on app.audit_events for insert to app_tenant
  with check (org_id = app.current_org_id() and actor_kind = 'member'
              and actor_user_id = app.current_user_id());
-- app_platform: insert any operator or system entry, read all.
create policy audit_platform_insert on app.audit_events for insert to app_platform
  with check (actor_kind in ('operator', 'system'));
create policy audit_platform_select on app.audit_events for select to app_platform using (true);

grant insert on app.audit_events to app_tenant;
grant insert, select on app.audit_events to app_platform;

-- Append-only for everyone, the owner included (decision 4).
create function app.audit_events_append_only() returns trigger language plpgsql as $$
begin raise exception 'app.audit_events is append-only' using errcode = '42501'; end $$;
create trigger audit_events_no_update_delete before update or delete on app.audit_events
  for each row execute function app.audit_events_append_only();
create trigger audit_events_no_truncate before truncate on app.audit_events
  for each statement execute function app.audit_events_append_only();
```

`occurred_at` comes from `now()` in the action's transaction. `org_id` references organizations without cascade, so an organization with entries can't be deleted by accident.

**API:** no endpoint, so no OpenAPI or isolation-suite change.

## Conventions
- **Tenant isolation:** `audit_events` has `org_id`, RLS enabled and forced, and a `TENANT_TABLES` entry; the generated tests prove a tenant can't read, forge or change another tenant's entries. Writes go only through the units of work.
- **Platform module:** the platform unit of work stays importable only from `src/application/platform/` and `src/server/`; only it can write entries for any organization.
- **Time:** `occurred_at` is `timestamptz` set by the database.
- **GDPR:** no customer PII in entries; the staff member appears only as a user ID. Payloads use the outbox's JSON type and the same rule. No IP address or user agent (decision 3).
- **State changes and outbox:** an audit entry isn't a domain event and doesn't go to the outbox (decision 1).
- **i18n, UI:** nothing user-facing.

## UI screens
None: no screen reads or writes the log in v1 (decision 5).

## Test plan
- **Unit:** action-name check (valid, too few parts, upper case); actor shapes; the platform unit of work refuses work that recorded nothing (with a fake).
- **Integration (real Postgres, RLS):**
  - the generated isolation tests on `audit_events` (read, no context, forged insert, update);
  - `runAs` → `ctx.audit.record` writes a `member` entry with the caller's user ID and the transaction's organization; an error thrown after `record` leaves no entry;
  - a tenant can't insert an `operator` or `system` entry, one with `org_id` null, or one naming a user other than the transaction's `app.user_id`;
  - platform `run` with an operator actor writes an entry for any organization and one with `org_id` null; with nothing recorded it rolls back its other writes;
  - update, delete and truncate fail as `app_tenant`, `app_platform` and the owner `postgres`;
  - the check constraints (actor shape, action format);
  - `notqueue_api` can't touch the table without switching role (generated).
- **E2E:** none (nothing visible).
- **Manual:** the Stage 1 demo step below on staging, after the merge.

## Implementation steps
1. `feat(audit): add audit entry model`: `src/core/audit/` with the actor, entry, action-name check and unit tests.
2. `feat(db): add append-only audit events table`: schema, migration `0004_audit_log` with grants and triggers, `TENANT_TABLES` entry, integration tests of policies, constraints and triggers.
3. `feat(audit): record audit entries in units of work`: `AuditLog` port, Drizzle adapter, `audit` in the actor and platform contexts, `PlatformUnitOfWork.run(actor, fn)` with the "nothing recorded" check, wiring, tests.
4. `docs(audit): document the audit log`: README, layer READMEs, Stage 1 demo step, FEATURES status and progress.

## Done when
- The tests above pass in CI, including the generated isolation tests on `audit_events`, and `pnpm check` is green.
- After the merge, the Stage 1 demo step on staging shows that an update of `app.audit_events` is refused even for the owner.
- `pnpm docs:check` passes, the `docs-reviewer` findings are fixed or answered in the PR.
- Baseline items on i18n and design don't apply (no UI).

Demo steps 19–21 in `docs/demos/stage-1.md` (deviation 3).

## Risks and open questions
- **No real use yet:** the port's shape is checked only by tests until F-AUTH-INVITES. Mitigation: the tests use actions those features will record (`staff.invitation.created`, `platform.organization.created`).
- **The "nothing recorded" check can be gamed** by recording a meaningless entry. It's a guard against forgetting, not against intent; code review covers the rest.
- **Owner trigger and future fixes:** a correction of entries (e.g. erasure ordered by a court) needs a migration that disables the trigger for one statement. Acceptable, and visible in the repo.
- No ROADMAP open question blocks this feature. Decision 6 adds one that blocks F-GDPR-DATA.

## Decisions to confirm
All six approved by the product owner on 2026-12-10 as recommended. Decision 6 added ROADMAP question 21.

1. **Audit log model (ADR):** recommended a separate append-only table `app.audit_events`, written by use cases through `ctx.audit` in the same transaction as the action, with the actor bound by the unit of work (a use case can't name another actor). Alternatives: reuse the outbox (rows are dispatched and may be pruned, and their consumers aren't the audience); triggers on the audited tables (catch row changes but not intent, and copy PII from the rows); logs or Sentry (not durable, not queryable, PII risk).
2. **Every `app_platform` transaction is attributed and audited (ADR):** recommended `PlatformUnitOfWork.run(actor, fn)` with an `operator` (user ID) or `system` (job name) actor, and a rollback when `fn` recorded no entry. This makes the "operator access is audited" promise in ADR-0005 and ADR-0022 enforced rather than a convention, operator reads of tenant data included. Operator volume is tiny, so an entry per read costs nothing. Alternative: audit only operator mutations, by convention.
3. **Entry content:** recommended actor, action, target, a payload with IDs, enums, numbers and booleans, and the database time; no IP address, no user agent, no request ID. IP and user agent are personal data that the log doesn't need to say who did what, as accounts are individual; the request ID would need plumbing from HTTP into the units of work, and Sentry already has no PII to correlate with. Alternative: add the request ID now (a nullable column and a field in the unit-of-work call).
4. **Append-only enforcement:** recommended both no `update`/`delete` grants and a trigger that refuses update, delete and truncate for every role, the owner included. Alternative: grants only (simpler, but the owner and any future role with `bypassrls` could edit history).
5. **No reader in v1:** recommended no endpoint and no screen now; the operator reads the log in the Supabase SQL editor, and an admin-facing "activity" view goes to "After 1.0" in ROADMAP. Alternative: `GET /api/v1/orgs/{orgId}/audit-events` for admins with a new `audit.read` permission (more surface, OpenAPI and isolation-suite entries, with no screen to use it until F-DESIGN-SYSTEM).
6. **Retention:** recommended no automatic deletion in this feature, and a new ROADMAP open question 21, "Audit log retention", **Blocks:** F-GDPR-DATA, with a suggested answer of 12 months (entries hold staff user IDs, which are personal data of the venue's employees). Alternative: decide the period now.

## Deviations
Recorded during implementation; none changes an ADR.

1. **Core checks named `isAuditAction`, `assertAuditRecord` and `assertAuditActor`**, not `parseAuditAction`: records stay plain objects and the adapter checks them before writing. They also check the target type (snake_case), the target ID (a UUID) and the system job name (kebab-case), which the plan didn't spell out.
2. **The "nothing recorded" check lives in `application`** (`auditedPlatformWork` in `src/application/audit/`, with `UnauditedPlatformWorkError`), so it has unit tests with a fake log; the platform unit of work in `infra` runs every transaction through it.
3. **Demo steps 19–21 instead of one `update` step.** The update and delete triggers fire per row, so on an empty staging table an `update` succeeds with no rows; step 19 uses `truncate`, which the statement trigger refuses. Step 20 shows a tenant can't read the log; step 21 points at the integration tests.
4. **Test cleanup helper `purgeAuditEvents`.** `seedTwoTenants` now also writes one audit entry per tenant, and two test files commit their seed and delete it afterwards; the trigger refused that cleanup. The helper disables the trigger inside its own transaction (only the owner can), as a correcting migration would.
5. **`src/server/units-of-work.ts` is unchanged.** The audit logs are built inside `src/infra/db/unit-of-work.ts`, so the composition root wires the same three units of work as before.

**After merge (product owner):** once "Migrate staging" has applied `0004`, run Stage 1 demo steps 19–21.
