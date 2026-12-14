# F-PLATFORM-CONSOLE: Operator console

- **Stage:** 1 (Tenancy, auth & operator console)
- **Status:** done (2026-12-11); plan approved 2026-12-10
- **Depends on:** F-AUTH-INVITES, F-AUDIT-LOG (both `done`)
- **Unblocks:** F-DESIGN-SYSTEM (restyles the console), F-GDPR-DATA (retention days, operator search), F-SEC-HARDENING (operator MFA, ROADMAP question 22); closes Stage 1
- **ADRs:** [ADR-0005](../../adr/0005-tenant-isolation-rls.md), [ADR-0022](../../adr/0022-database-roles-and-tenant-scoped-transactions.md), [ADR-0029](../../adr/0029-api-managed-sessions-and-local-jwt-verification.md), [ADR-0032](../../adr/0032-authorization-model.md), [ADR-0033](../../adr/0033-tenant-addressed-api-paths.md), [ADR-0034](../../adr/0034-append-only-audit-log-written-in-the-action-transaction.md), [ADR-0035](../../adr/0035-every-platform-transaction-is-audited.md), [ADR-0036](../../adr/0036-invitation-tokens-addressed-by-organization.md), [ADR-0037](../../adr/0037-app-sent-staff-emails-over-smtp.md), [ADR-0038](../../adr/0038-supabase-secret-key-in-the-request-path.md); new: [ADR-0039](../../adr/0039-platform-admins-and-platform-access-class.md) (decisions 1 and 2), [ADR-0040](../../adr/0040-what-suspension-blocks.md) (decision 4), superseded by [ADR-0041](../../adr/0041-suspension-answers-403-everywhere.md) (deviation 8)

## Goal
A platform admin signs in, creates an organization with its first venue and invites its first admin in one step, then manages organizations and venues (add a venue, suspend, reactivate, set retention days). The invited admin accepts, signs in and sees only their own organization, which meets ROADMAP Stage 1 "Done when". Every operator request leaves an audit entry, and anyone who isn't a platform admin gets 404 from every operator endpoint.

## Scope
- **Platform admins (decision 1):** table `app.platform_admins` (one row per operator user). No endpoint adds operators: the product owner inserts the row in the Supabase SQL editor, and the local seed adds `operator@demo.local`.
- **Operator check (decision 1):** `PlatformUnitOfWork.run` checks, inside its transaction, that an `operator` actor is in `platform_admins`, and otherwise throws `NotAPlatformAdminError` before `fn` runs (the ADR-0035 follow-up). `system` actors skip the check.
- **`/me` (decision 1):** gains `isOperator`, read in the user transaction (`app_user` may read its own `platform_admins` row), so `/app` links to the console.
- **Platform module `src/application/platform/`** (its first use cases):
  - `createTenant`: organization, first venue and first-admin invitation in one platform transaction, with the email sent last (ADR-0037);
  - `listOrganizations`, `getOrganization` (with its venues, member count and pending invitations);
  - `addVenue`, `setOrganizationStatus`, `setVenueStatus` (suspend, reactivate), `setRetentionDays`;
  - `inviteAdmin`, `resendInvitation`, `revokeInvitation` for an organization (decision 6).
- **Shared invitation core (decision 5):** the F-AUTH-INVITES create, resend and revoke logic moves behind an `InvitationScope` interface (the organization, venues, memberships, invitations, audit and outbox for one organization). The tenant `runAs` context and a platform per-organization scope both provide it, so the tenant use cases and the operator ones share one implementation (F-AUTH-INVITES deviation 6).
- **Suspension (decision 4):**
  - a suspended organization's members get 403 `organization_suspended` on tenant requests;
  - `/me/memberships` and `/app` show the organization as suspended;
  - its invitations can't be previewed or accepted (403 `organization_suspended`, ADR-0041);
  - a suspended venue keeps working for its organization's staff, marked as suspended; public flows (F-PUBLIC-VENUE, F-QUEUE-JOIN) will refuse it.
- **Retention days (decision 3, ROADMAP question 7):** column `organizations.retention_days`, default 30, editable by the operator in the range 1–365. F-GDPR-DATA uses it.
- **API:** a fourth access class, `platform` (decision 2), and routes under `/api/v1/platform/…` (see below); new problem codes; `docs/api/openapi.json`.
- **Screens** (unstyled default components, as for the other Stage 1 screens; PL and EN):
  - `/platform`: list of organizations;
  - `/platform/orgs/new`: "create tenant" form;
  - `/platform/orgs/[orgId]`: details with venues, invitations, status and retention.
- **Seed and demo:** `pnpm db:seed` adds `operator@demo.local` as platform admin; a Stage 1 demo section for the operator path on a preview.

What later features need from this one:
- **F-DESIGN-SYSTEM:** the three screens, to restyle.
- **F-GDPR-DATA:** `organizations.retention_days`; the platform module and its audited unit of work for search, export and erase by the operator.
- **F-SEC-HARDENING:** one place to require MFA, the operator check in `PlatformUnitOfWork.run` and the `platform` access class (question 22).
- **F-PUBLIC-VENUE, F-QUEUE-JOIN:** the suspension rule for organizations and venues (ADR-0041).

## Out of scope
| Item | Feature that delivers it |
|---|---|
| MFA for the operator account | F-SEC-HARDENING (ROADMAP question 22) |
| Adding or removing operators in the product | Not in v1: one operator, SQL by the product owner |
| Styled console | F-DESIGN-SYSTEM |
| Editing venue settings (locales, contact fields, hours, branding) | F-VENUE-LOCALES, F-VENUE-SETTINGS, F-VENUE-HOURS, F-BRANDING |
| Operator search, export and erasure of customer data; the retention job | F-GDPR-DATA |
| Reading the audit log in the product | Not in v1 (F-AUDIT-LOG decision 5): the SQL editor |
| Deleting organizations or venues | Not in v1: suspend instead |
| Operator invitations on production | F-RELEASE-READINESS (`SMTP_URL` with the product domain, ADR-0031); until then they answer 503 `email_unavailable` there |

## Affected modules
- **core:**
  - `tenancy/`: `RecordStatus` transitions (`active` ⇄ `suspended`), `RetentionDays` (1–365), `isTimeZone` (IANA, `Intl.supportedValuesOf("timeZone")` plus `UTC`);
  - `audit/`: no change; the new action names fit `isAuditAction`.
- **application:**
  - `platform/` (use cases above, `NotAPlatformAdminError`);
  - `invitations/` (the `InvitationScope` refactor);
  - `ports/platform-unit-of-work.ts` (organization and venue repositories, `scope(orgId)` for invitations);
  - `ports/user-unit-of-work.ts` (`isPlatformAdmin`);
  - `authz/` (`OrganizationSuspendedError`, raised by `runAs`).
- **infra:**
  - `db/schema/platform-admins.ts`, `organizations.ts` (`retention_days`), migration `0006`;
  - `db/unit-of-work.ts` (the operator check, platform repositories, per-organization scope);
  - `db/memberships.ts` (`findActor` returns the organization's status);
  - `db/testing/` registries; `db/demo-tenant.ts` and the seed (operator user).
- **api:**
  - `access.ts` (`platform`) and `routes/platform.ts`;
  - `problems.ts` (`organization_suspended`, `venue_slug_taken`, `invalid_time_zone`);
  - `/me` (`isOperator`) and `/me/memberships` (`status`);
  - `docs/api/openapi.json`.
- **server:** wiring in `api.ts` and `use-cases.ts`; `src/server/isolation.int.test.ts` covers the `platform` class.
- **app:** `/platform` pages and the link on `/app`; the suspended state on `/app` and `/invite`.
- **i18n:** `platform.*`, `errors.*`, `staffHome.*` additions in `pl.json` and `en.json`.
- **Repo config:** none beyond the registries; the dependency-cruiser rule for `PlatformUnitOfWork` already allows `src/application/platform/`.

## Data model and API changes
**Migration `0006_platform_console.sql`** (generated, plus hand-written grants as in `0003` and `0005`):
- Table `app.platform_admins`: `user_id uuid primary key references auth.users(id) on delete cascade`, `created_at timestamptz not null default now()`.
  - RLS enabled and forced. `app_user`: `select` where `user_id = app.current_user_id()`. `app_platform`: `select` all. No `insert`, `update` or `delete` for any API role: operators are added by the owner in SQL.
  - In `USER_TABLES` (scoped by `user_id`).
- `app.organizations`: `retention_days integer not null default 30`, check `retention_days between 1 and 365`.
- `app_platform`, with policies `using (true)` and `with check (true)`:
  - `select`, `insert`, `update` on `app.invitations`, and `select`, `insert` on `app.invitation_venues`;
  - `select` on `app.memberships` (member count, "already a member" check).

  It already has `select`, `insert` and `update` on organizations and venues, `insert` on the outbox, and `insert` and `select` on the audit log.
- Grants: `select` on `app.platform_admins` to `app_user` and `app_platform`.

**Routes** (all `platform` access class; anonymous → 401 `unauthenticated`, signed in but not a platform admin → 404 `not_found`):

| Method and path | Body | Success | Errors |
|---|---|---|---|
| `GET /platform/organizations` | – | 200 `{ organizations: [{ orgId, name, status, venueCount, memberCount, createdAt }] }` | – |
| `POST /platform/organizations` | `{ name, venue: { name, slug, timezone, defaultLocale }, admin: { email, locale } }` | 201 `{ orgId, venueId, invitation }` | 400 `validation_failed` (`invalid_time_zone` in `errors`), 409 `venue_slug_taken`, 503 `email_unavailable`, 503 `auth_unavailable` |
| `GET /platform/organizations/{orgId}` | – | 200 `{ orgId, name, status, retentionDays, venues: [...], invitations: [...], memberCount, serverTime }` | 404 `not_found` |
| `PATCH /platform/organizations/{orgId}` | `{ status?, retentionDays? }` | 200 the organization | 400, 404 |
| `POST /platform/organizations/{orgId}/venues` | `{ name, slug, timezone, defaultLocale }` | 201 `{ venueId }` | 400, 404, 409 `venue_slug_taken` |
| `PATCH /platform/organizations/{orgId}/venues/{venueId}` | `{ status }` | 200 the venue | 400, 404 |
| `POST /platform/organizations/{orgId}/invitations` | `{ email, locale }` (role `admin`, scope `all`) | 201 invitation | as F-AUTH-INVITES create, plus 404 |
| `POST /platform/organizations/{orgId}/invitations/{invitationId}/resend` | – | 200 invitation | as F-AUTH-INVITES resend |
| `DELETE /platform/organizations/{orgId}/invitations/{invitationId}` | – | 204 | as F-AUTH-INVITES revoke |

Changed:
- `GET /me` adds `isOperator: boolean`.
- `GET /me/memberships` adds `orgStatus` (deviation 9).
- Tenant routes may answer 403 `organization_suspended`.
- `POST /invitations/preview` and `POST /invitations/accept` may answer 403 `organization_suspended` (ADR-0041).

All changes are additive, so `/api/v1` stays.

## Conventions
- **Tenant isolation:**
  - `platform_admins` belongs to a person, so it goes in `USER_TABLES`; the catalog test covers it.
  - Cross-tenant access happens only in `src/application/platform/` through `PlatformUnitOfWork`.
  - The isolation suite gets the `platform` class: for every platform route, a member of tenant A who isn't an operator gets 404, and an anonymous caller gets 401.
  - The operator's per-organization scope filters by `org_id` explicitly, because `app_platform` policies are `using (true)`. An integration test proves that the scope for organization B neither reads nor writes A's invitations.
- **Audit:** every platform transaction records at least one entry with the `operator` actor (ADR-0035).
  - Reads: `platform.organization.listed` (no target ID) and `platform.organization.viewed`.
  - Writes:
    - `platform.organization.created`, `platform.organization.suspended`, `platform.organization.reactivated`, `platform.organization.retention_changed` (payload `from` and `to`);
    - `platform.venue.created`, `platform.venue.suspended`, `platform.venue.reactivated`;
    - `staff.invitation.created`, `staff.invitation.resent` and `staff.invitation.revoked` with the operator as actor and the organization's `org_id`.
  - Payloads hold IDs, enums and numbers, never names or addresses.
- **State changes:**
  - Organization and venue status change only through the core transition; each change writes an outbox event (`organization.created`, `organization.suspended`, `organization.reactivated`, `venue.created`, `venue.suspended`, `venue.reactivated`, `invitation.*`) in the same transaction, with IDs only.
- **Business logic in the API layer:** pages call the use cases from `src/server/use-cases.ts`, and forms post to `/api/v1`.
- **API contracts:** `defineRoute` with the `platform` class, problem codes in `problems.ts`, `pnpm api:spec`.
- **i18n:** all strings in `platform.*` and `errors.*`, in PL and EN. The venue name is entered as `LocalizedText` in the default locale only; other locales come in F-VENUE-LOCALES.
- **Time:**
  - `created_at` comes from the database.
  - The console shows no wall-clock times except the invitation expiry, which uses the existing formatter in the first venue's timezone, as on the admin invitations page.
  - `timezone` is checked as an IANA name, and responses with expiries include `serverTime`.
- **GDPR:**
  - The admin's address is stored only in the invitation, as in F-AUTH-INVITES.
  - No PII reaches logs, URLs, audit or outbox payloads.
  - Organization and venue names are business data, not PII, but they stay out of audit payloads anyway.
- **Accessibility and UI:** default components with labelled fields, `role="alert"` and `role="status"` messages; checked at phone and tablet sizes with PL as the longest locale. axe comes with F-DESIGN-SYSTEM, as for the other Stage 1 screens.

## UI screens
Platform operator surface ([DESIGN.md §1](../../DESIGN.md#1-surfaces--user-contexts): desktop, functional over polished), unstyled default components until F-DESIGN-SYSTEM. No mockup: the hi-fi mockups don't cover the console, and DESIGN.md asks for tables and forms from the shared set.
- `/platform`: table of organizations (name, status, venues, members) with a link to each, and "Nowa organizacja".
- `/platform/orgs/new`: one form with three fieldsets.
  - Organization: name.
  - First venue: name, slug, timezone select (default `Europe/Warsaw`), default language.
  - First admin: email, email language.

  On success it opens the organization page with "Wysłano zaproszenie na adres …".
- `/platform/orgs/[orgId]`:
  - status with "Zawieś" / "Przywróć";
  - retention days field;
  - venues table, each with suspend/reactivate, plus an "add venue" form;
  - pending invitations with resend and revoke, plus an "invite admin" form.
- `/app`: a "Konsola operatora" link for operators, and "Zawieszona" next to a suspended organization (its links disabled).
- `/invite`: a message for a suspended organization.

## Test plan
- **Unit:**
  - core: status transitions, retention range, `isTimeZone` (valid, unknown, offsets like `+01:00` refused);
  - use cases with fake ports and a fake clock: create tenant (slug taken, bad timezone, email failure rolls back), suspend and reactivate (and repeating either one), retention change audited with from/to, operator invitations;
  - route handlers and problem mapping; `/me` `isOperator`.
- **Integration (local stack):**
  - migration, RLS and grants for `platform_admins`: a user reads only their own row, `app_tenant` reads nothing, no API role writes;
  - the operator check in `PlatformUnitOfWork.run` (a non-operator and a deleted operator are refused, and nothing is written);
  - the per-organization scope never touches another organization;
  - suspension: `runAs` refuses a suspended organization, and acceptance answers `organization_suspended`;
  - the isolation suite with the `platform` class and the existing tenant recipes;
  - `createTenant` end to end with Mailpit.
- **E2E:**
  - `@local`: the operator creates a tenant, the email arrives in Mailpit, the admin accepts in a fresh context, signs in and sees only the new organization (ROADMAP Stage 1 "Done when"); the operator suspends it, and the admin sees "Zawieszona"; the operator reactivates it.
  - On previews: the test user (not an operator) gets 404 from `/platform` and from `GET /api/v1/platform/organizations`.
- **Manual:** Stage 1 demo, operator section, on a preview with the product owner as operator.

## Implementation steps
1. `feat(db): add platform admins and retention days`: migration `0006`, schema, registries, grants, seed operator, RLS tests.
2. `feat(platform): check the operator in the platform unit of work`: the check in `run`, `NotAPlatformAdminError`, `isPlatformAdmin` in the user unit of work, `/me` `isOperator`; tests.
3. `refactor(invites): share the invitation core with the platform module`: `InvitationScope`, tenant behaviour unchanged (existing tests green).
4. `feat(platform): add operator use cases`: core rules, platform repositories and per-organization scope, the use cases, audit and outbox; unit and integration tests.
5. `feat(tenancy): enforce organization suspension`: `runAs`, acceptance, `/me/memberships` status; tests.
6. `feat(api): add platform routes`: the `platform` access class, routes, problems, OpenAPI, isolation suite.
7. `feat(platform): add operator console screens`: the three pages, the `/app` link and suspended states, i18n.
8. `test(e2e): cover operator onboarding`: the `@local` flow and the preview check of 404 for non-operators.
9. `docs(platform): document the operator console`: README, layer READMEs, Stage 1 demo section, FEATURES and ROADMAP (question 7, Stage 1 progress).

## Done when
- From ROADMAP Stage 1: "the operator creates a tenant, its admin accepts the invite and logs in, and the admin sees only their own organization" works on a preview and in the `@local` E2E. "An automated suite proves that a second tenant's data is inaccessible through every endpoint" now includes the `platform` routes.
- Stage 1 demo: the operator section passes on a preview, and with it Stage 1 can be marked `done` once its demo has run.
- Baseline definition of done:
  - lint, typecheck, unit, integration and E2E in CI;
  - `pnpm docs:check` green and the docs-reviewer findings handled;
  - the isolation suite covers the new endpoints;
  - all strings in PL and EN;
  - screens unstyled until F-DESIGN-SYSTEM, as for the rest of Stage 1.

## Risks and open questions
- **ROADMAP question 7 (retention period):** resolved for this plan by decision 3: default 30 days, editable per organization between 1 and 365. Legal counsel confirms it with the first client; a later change of the default is one migration and doesn't touch existing organizations.
- **The operator reads across tenants, without MFA until F-SEC-HARDENING** (question 22). Mitigations:
  - one operator account, the product owner's, with a strong password;
  - every operator request is audited (ADR-0035);
  - non-operators get 404;
  - the operator check runs in the same transaction as the work, so removing the row takes effect at once.
- **The Supabase secret key can take over the operator account** (ADR-0038); covered by the same F-SEC-HARDENING items.
- **No operator invitations on production until the product domain** (ADR-0031): they answer 503 `email_unavailable`. Production has no clients before F-RELEASE-READINESS, so nothing is blocked; the demo runs on a preview.
- **Venue slugs are global**, so two organizations can't both use `bistro`. The form answers 409 `venue_slug_taken`, and the operator picks another.
- **The invitation refactor touches tested code** (step 3). Mitigation: a step of its own, with no behaviour change and the F-AUTH-INVITES tests unchanged and green.

## Decisions to confirm
All approved by the product owner on 2026-12-10 as recommended. Decisions 1 and 2 are recorded in [ADR-0039](../../adr/0039-platform-admins-and-platform-access-class.md), 4 in [ADR-0040](../../adr/0040-what-suspension-blocks.md); decision 3 resolves ROADMAP question 7 for this feature.

1. **Platform admins and the operator check (ADR):** recommended a table `app.platform_admins`, written only by the owner in SQL, and the check inside `PlatformUnitOfWork.run` for every `operator` actor, so no operator use case can skip it and removal takes effect at once. Alternatives:
   - a claim in the Supabase JWT (`app_metadata.role`), which would need the secret key to set it and would stay valid for an hour after removal;
   - an `operator` membership role, which F-AUTH-RBAC rejected because platform admins aren't members of an organization.
2. **Platform routes and their access class (ADR):** recommended a fourth access class `platform` under `/api/v1/platform/…`, where a non-operator gets 404 (not 403), so the console's existence isn't revealed. The isolation suite checks every platform route for it. This extends ADR-0033's list of classes, so ADR-0039 records decisions 1 and 2 together and links ADR-0033 as extended. Alternative: operator routes under `/orgs/{orgId}` with a bypass of the membership check, which mixes tenant and platform access on one path.
3. **Retention days (ROADMAP question 7):** recommended a default of 30 days, editable 1–365 per organization by the operator, to be confirmed with legal counsel. Alternative: a fixed 30 days in v1, without the column; but F-GDPR-DATA expects a per-organization value, and the FEATURES row promises "set retention days".
4. **What suspension blocks (ADR):** recommended:
   - **Suspended organization:** its members get 403 `organization_suspended` on every tenant request, `/app` shows it as suspended, and its invitations can't be accepted. The operator still sees and manages it.
   - **Suspended venue:** it stays visible to its organization's staff, marked as suspended. Public flows (F-PUBLIC-VENUE, F-QUEUE-JOIN) treat it as unavailable.
   - The rule applies to every later feature, hence ADR-0040.

   Alternatives:
   - 404 for a suspended organization, as if it didn't exist: members wouldn't know why;
   - hiding suspended venues from staff too: an admin couldn't see what was suspended.
5. **Sharing the invitation core:** recommended an `InvitationScope` interface that both the tenant `runAs` context and a platform per-organization scope implement, so the operator path reuses F-AUTH-INVITES' rules (pending limit, one pending per address, already-a-member check, email last) instead of copying them. Alternatives:
   - the operator use case calls the tenant `runAs` with a fake member actor, which would forge the audit actor;
   - separate operator code, which duplicates the rules.
6. **Operator invitation management:** recommended "invite admin", resend and revoke on the organization page, since a lost first email otherwise leaves the organization without an admin and with no fix but SQL. Alternative: create only, with resend left to F-STAFF-MGMT, which serves the organization's own admins, not the operator.
7. **One "create tenant" request:** recommended organization, first venue and admin invitation in one transaction, so a failed email or a taken slug leaves nothing half-created. Alternative: three separate steps in the console, simpler endpoints but partial tenants to clean up.
8. **Operators on previews:** recommended that the E2E test user stays a non-operator, so "Preview E2E" checks the 404 and the operator flow runs `@local`. The product owner's own staging account becomes the operator for the demo, through the SQL in the demo setup. Alternative: make the E2E user an operator on staging, which would let the job's credentials read every staging tenant.

## Deviations
Recorded during implementation; none changes an ADR.

1. **`NotAPlatformAdminError` answers 404 from step 2**, not step 6: the API maps it with `NotAMemberError`, so it never surfaces as a 500 before the platform routes exist.
2. **Use case names and one update for the organization:** `getOrganizationDetails` (not `getOrganization`, which is the member's read), `updateOrganization` (status and retention days in one transaction, for one `PATCH`, instead of `setOrganizationStatus` and `setRetentionDays`), and `inviteOrganizationAdmin`, `resendOrganizationInvitation`, `revokeOrganizationInvitation`.
3. **Outbox event types have three parts,** like the existing ones: `tenancy.organization.{created,suspended,reactivated}` and `tenancy.venue.{created,suspended,reactivated}`. A retention change also writes `tenancy.organization.retention_changed` (payload `from`, `to`), since it is a state change.
4. **Setting a status or retention days a record already has changes nothing** and records `platform.organization.viewed` or `platform.venue.viewed`: the request read tenant data, and ADR-0035 requires an entry.
5. **`isTimeZone` also accepts IANA aliases** the runtime resolves (e.g. `Asia/Kolkata`, `Europe/Kyiv`, which ICU lists as `Asia/Calcutta` and `Europe/Kiev`), in their exact case; `Etc/` zones, abbreviations such as `CET` and offsets are refused. The picker lists the canonical names.
6. **Organization and venue names** are trimmed and 1–120 characters (`checkName` in `core/tenancy/organization.ts`); the plan didn't set a limit.
7. **`infra/db/platform.ts` doesn't import the platform port:** dependency-cruiser allows it only in `unit-of-work.ts`, which checks the repositories against it. `drizzleVenueRepository` now takes `orgId` and filters by it, so the platform scope doesn't rely on RLS; `pgErrorCode` moved from the test helpers to `infra/db/pg-errors.ts`.
8. **One status for `organization_suspended`:** ADR-0040 gave it 403 on tenant requests and 409 on invitations, but the problem registry (ADR-0014) allows one status per code. The product owner chose 403 everywhere (2026-12-11), recorded in [ADR-0041](../../adr/0041-suspension-answers-403-everywhere.md), which supersedes ADR-0040; the plan's suspension rule and API changes above say 403.
9. **`GET /me/memberships` names the field `orgStatus`,** next to the flat `orgId` and `orgName`, not `organization.status`. Previewing or accepting an invitation checks suspension only after the token is found and still open, so not-found and expired answers come first and only a valid link learns of the suspension.
10. **A guard before validation:** `createApi` puts `requireOperator` in front of every `/platform/…` route; it asks `isOperator` (the user's own `platform_admins` row, in a user transaction) before the body is validated, so a non-operator gets 404 even for a malformed request, which would otherwise answer 400 and reveal the console. The platform unit of work still checks in every transaction (ADR-0039).
11. **`invalid_time_zone` is a field error code** (`errors[].code` of `validation_failed`), not a problem code; the only new problem codes are `organization_suspended` and `venue_slug_taken`. The API's `IanaTimeZone` schema now uses `isTimeZone` from core, so there is one timezone rule.
12. **`POST /platform/organizations/{orgId}/venues` answers the venue** (`PlatformVenue`), not only `{ venueId }`, like the venue `PATCH`.
13. **Field errors of `POST …/venues` have no `venue.` prefix** (`body.slug`, not `body.venue.slug`): its body is the venue itself. Creating an organization keeps `body.venue.*`.
14. **The console shows no invitation expiry time,** only an "expired" flag, as the admin invitations page does today; the plan assumed that page formats the expiry. The console therefore shows no wall-clock time at all.
15. **The "invitation sent" message after creating an organization** reads the address from `sessionStorage` (never the URL), for a minute or until the first change on the organization's page.
16. **Venues on the organization's page are a list,** not a table, like the other unstyled Stage 1 screens; F-DESIGN-SYSTEM restyles them. The organizations list is a table.
17. **Invitation fixes from F-AUTH-INVITES (2026-12-14, `fix/f-auth-invites`, F-AUTH-INVITES deviation 13):** the shared core now creates and resends under the organization's invitation lock; `POST /platform/organizations/{orgId}/invitations/{invitationId}/resend` can answer 409 `invitation_limit_reached` when it reopens an expired invitation and 50 are open; the console's resend and revoke buttons name the address in their `aria-label`.
