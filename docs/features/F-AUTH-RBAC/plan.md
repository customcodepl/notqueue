# F-AUTH-RBAC: Roles & authorization

- **Stage:** 1 (Tenancy, auth & operator console)
- **Status:** done (2026-12-09); plan approved 2026-12-09
- **Depends on:** F-TENANT-CORE (done), F-AUTH-LOGIN (done)
- **Unblocks:** F-AUTH-INVITES, and through it F-PLATFORM-CONSOLE and F-STAFF-MGMT; F-VENUE-LOCALES, F-STAFF-DASHBOARD, F-REALTIME and every later staff or admin endpoint
- **ADRs:** [ADR-0004](../../adr/0004-business-logic-in-own-api.md), [ADR-0005](../../adr/0005-tenant-isolation-rls.md), [ADR-0014](../../adr/0014-api-conventions.md), [ADR-0015](../../adr/0015-composition-root.md), [ADR-0022](../../adr/0022-database-roles-and-tenant-scoped-transactions.md), [ADR-0029](../../adr/0029-api-managed-sessions-and-local-jwt-verification.md), [ADR-0030](../../adr/0030-user-scoped-transactions.md); new: [ADR-0032](../../adr/0032-authorization-model.md) (decisions 1–4 and 6), [ADR-0033](../../adr/0033-tenant-addressed-api-paths.md) (decisions 5 and 7)

## Goal
A signed-in user who belongs to an organization sees, on `/app` and through `/api/v1`, only the organizations and venues their memberships give them, and can act only as their role allows. A request for another organization's data answers 404 whatever the endpoint. An automated suite, generated from the route list, proves this for every endpoint, including the ones added before this feature, and fails when a new endpoint isn't classified.

## Scope
- **Memberships.** Tables `app.memberships` (one per user and organization: role, venue scope, status) and `app.membership_venues` (the venues of a membership with a `selected` scope), see "Data model".
- **Roles and permissions in `core`** (`src/core/authz/`), pure and unit-tested:
  - `Role`: `admin` | `staff` (decision 1);
  - `Permission` and the role → permission map (decision 2);
  - `VenueScope`: `all` | `{ selected: VenueId[] }`; an admin always has `all`;
  - `Actor` (user, organization, role, venue scope) and `authorize(actor, permission, venueId?)`, which returns `ok`, `forbidden` or `not_found` (a venue outside the scope is `not_found`, decision 4).
- **User context in tenant transactions** (ADR-0030 follow-up):
  - `withTenantTransaction(db, orgId, fn, { userId })` also sets `app.user_id` transaction-locally; without a user it clears it, as `withUserTransaction` clears `app.org_id`.
  - `TenantUnitOfWork.runAs(userId, orgId, fn)`: in one transaction, reads the user's active membership in `orgId` as its first query and hands `fn` a context with `actor`. No active membership throws `NotAMemberError` before `fn` runs (decision 3). `run(orgId, fn)` stays for work without a signed-in user (public and system flows of later features).
- **Authorization in the application layer** (decision 3): use cases call `authorize` on `ctx.actor`, so Server Components that call `application/` directly get the same checks as the API. The API layer only maps `NotAMemberError` and `NotFoundError` to 404 `not_found` and `ForbiddenError` to 403 `forbidden` in `onError`.
- **Endpoints** (see "Data model and API changes"): the first tenant endpoints, enough to show "the admin sees only their own organization" and to exercise the suite:
  - `GET /api/v1/me/memberships`: the caller's organizations, role and accessible venues;
  - `GET /api/v1/orgs/{orgId}`: one organization with the venues the caller can access;
  - `GET /api/v1/orgs/{orgId}/venues/{venueId}`: one venue's read model (name, slug, timezone, locales), which F-VENUE-LOCALES and F-STAFF-DASHBOARD build on.
- **User-scoped reads of memberships** (decision 6): `app_user` may read its own memberships, and the organizations and venues they cover, so `/me/memberships` lists every organization in one user transaction.
- **Access class per route** (decision 7): every route declares `public`, `user` or `tenant` with a small helper around `createRoute`, published as the OpenAPI extension `x-access`.
- **Per-endpoint isolation suite** (`src/api/isolation.int.test.ts`):
  - reads the route list from the app's OpenAPI registry; a route without `x-access`, or a `tenant` route without a request recipe in the suite's manifest, fails the suite;
  - `tenant` routes: user A (admin of tenant A) calls each route with tenant B's IDs and gets 404 `not_found`; with A's own IDs the same call doesn't answer 404 (so the test can't pass by accident); a staff member of A scoped to venue A1 gets 404 for venue A2;
  - `user` routes: user A's response contains none of tenant B's IDs;
  - `public` routes: no tenant data in the response (health, auth);
  - runs `createApi` with the real units of work on the local stack and a fake token verifier that maps test tokens to the seeded users (the database is real, auth is not: verification is covered by F-AUTH-LOGIN's tests).
- **Harness:** both new tables in `TENANT_TABLES`; `seedTwoTenants` gets an admin member per tenant and a second venue in tenant A; user-isolation tests for the new `app_user` policies.
- **Landing page `/app`** (unstyled, as Stage 1): replaces the placeholder with the caller's organizations, their role and venues; a user without a membership sees "Nie masz jeszcze dostępu do żadnej organizacji" and can still change the password and sign out.
- **Seed:** `pnpm db:seed` makes `staff@demo.local` an admin of the demo organization, and adds `venue-staff@demo.local` as staff scoped to the demo venue.
- **Docs:** two ADRs, `src/core/README.md` (`authz/`), `src/application/README.md`, `src/api/README.md` (access classes, the suite), README (architecture: authorization), CLAUDE.md "Tenant isolation" (how a new endpoint joins the suite), `docs/demos/stage-1.md`, FEATURES.md (also the F-AUTH-RBAC description, see decision 3).

What later features need from this one:
- **F-AUTH-INVITES:** the membership tables, `Role`, `VenueScope`, and the rule that a membership is unique per user and organization; it grants `insert` on them to the role that accepts invitations.
- **F-PLATFORM-CONSOLE:** the same tables, written through `app_platform` for the first admin; platform admins are its own table, not a membership role.
- **F-STAFF-MGMT:** `status = disabled` takes effect on the next request, because `runAs` reads the membership every time (ADR-0029 relies on it).
- **F-VENUE-LOCALES, F-STAFF-DASHBOARD:** `runAs`, the permissions `venue.configure` and `queue.operate`, the venue read model, and the `x-access` + manifest rule for their endpoints.
- **F-REALTIME:** private venue channels are authorized by Supabase Realtime with the user's JWT, outside our API; it can add a `security definer` function over `app.memberships` keyed by `auth.uid()`. The table is shaped for it (user ID from `auth.users`, venue scope in rows).

## Out of scope
| Item | Feature that delivers it |
|---|---|
| Creating memberships through the product (invite, accept) | F-AUTH-INVITES |
| Platform admins, operator access to tenants, first admin of a new organization | F-PLATFORM-CONSOLE |
| Changing a role or scope, disabling a member, last-admin protection | F-STAFF-MGMT |
| Audit of membership changes | F-AUDIT-LOG (no membership changes happen here outside the seed) |
| Venue scope enforced in RLS | Not planned (decision 4) |
| Realtime channel authorization | F-REALTIME |
| Choosing an "active organization" in the UI beyond the list on `/app` | F-VENUE-LOCALES (the admin navigation shell) |
| Landing page in the design system | F-DESIGN-SYSTEM (restyles Stage 1 screens) |

## Affected modules
- **core:** `authz/` (`role.ts`, `permissions.ts`, `venue-scope.ts`, `authorize.ts`), errors `NotAMemberError`, `ForbiddenError`, `NotFoundError` (or in `application/`, whichever the layer rules allow without a cycle).
- **application:** `ports/tenant-unit-of-work.ts` (`runAs`, `actor`, repositories), `ports/user-unit-of-work.ts` (memberships repository); use cases `authz/list-my-memberships.ts`, `tenancy/get-organization.ts`, `tenancy/get-venue.ts`.
- **infra:** `db/schema/memberships.ts`, migration `0003_memberships`, `db/memberships.ts` (repository and mapper), `db/tenant-transaction.ts` (user context), `db/unit-of-work.ts` (`runAs`), `db/seed.ts`, `auth/demo-staff.ts` (second user), `db/testing/` (seed, registry).
- **api:** `access.ts` (route helper and `x-access`), `routes/memberships.ts`, `routes/organizations.ts`, `schemas/ids.ts` (path params), error mapping in `app.ts`, `problems.ts` (`forbidden`), `isolation.int.test.ts`, `docs/api/openapi.json`; existing routes declare their class.
- **app:** `/app` page.
- **server:** wiring of the new use cases in `api.ts`.
- **i18n:** `staffHome.*` keys for the list and the empty state, `errors.forbidden`, in PL and EN.

## Data model and API changes
**Migration `0003_memberships.sql`** (generated, plus hand-written parts as in `0001` and `0002`):

```sql
create type app.member_role as enum ('admin', 'staff');
create type app.venue_scope as enum ('all', 'selected');
create type app.membership_status as enum ('active', 'disabled');

create table app.memberships (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references app.organizations (id),
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        app.member_role not null,
  venue_scope app.venue_scope not null default 'all',
  status      app.membership_status not null default 'active',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (org_id, user_id),
  unique (org_id, id),                               -- target of the composite FK below
  check (role <> 'admin' or venue_scope = 'all')     -- an admin always sees every venue
);
create index memberships_user_id_idx on app.memberships (user_id);

alter table app.venues add constraint venues_org_id_id_key unique (org_id, id);

create table app.membership_venues (
  org_id        uuid not null,
  membership_id uuid not null,
  venue_id      uuid not null,
  primary key (membership_id, venue_id),
  -- Both FKs carry org_id, so a membership can't point at another tenant's venue.
  foreign key (org_id, membership_id) references app.memberships (org_id, id) on delete cascade,
  foreign key (org_id, venue_id) references app.venues (org_id, id)
);
create index membership_venues_venue_idx on app.membership_venues (org_id, venue_id);

create trigger memberships_updated_at before update on app.memberships
  for each row execute function app.set_updated_at();

alter table app.memberships enable row level security;
alter table app.memberships force row level security;
alter table app.membership_venues enable row level security;
alter table app.membership_venues force row level security;

-- Tenant role: the membership read inside the tenant transaction.
grant select on app.memberships, app.membership_venues to app_tenant;
create policy memberships_tenant on app.memberships for select to app_tenant
  using (org_id = app.current_org_id());
create policy membership_venues_tenant on app.membership_venues for select to app_tenant
  using (org_id = app.current_org_id());

-- User role (decision 6): own memberships, and the organizations and venues they cover.
grant select on app.memberships, app.membership_venues, app.organizations, app.venues to app_user;
create policy memberships_own on app.memberships for select to app_user
  using (user_id = app.current_user_id());
create policy membership_venues_own on app.membership_venues for select to app_user
  using (exists (select 1 from app.memberships m
                 where m.id = membership_venues.membership_id
                   and m.user_id = app.current_user_id()));
create policy organizations_member on app.organizations for select to app_user
  using (exists (select 1 from app.memberships m
                 where m.org_id = organizations.id and m.user_id = app.current_user_id()
                   and m.status = 'active'));
create policy venues_member on app.venues for select to app_user
  using (exists (select 1 from app.memberships m
                 where m.org_id = venues.org_id and m.user_id = app.current_user_id()
                   and m.status = 'active'
                   and (m.venue_scope = 'all'
                        or exists (select 1 from app.membership_venues mv
                                   where mv.membership_id = m.id and mv.venue_id = venues.id))));
```

- No `insert`, `update` or `delete` grants: nothing in the product writes memberships yet (the seed runs as owner). F-AUTH-INVITES and F-PLATFORM-CONSOLE grant what their use cases need (ADR-0022, least privilege).
- `memberships` has `org_id`, so it's a tenant table, but it also holds the `user_id`. Both registries test it: tenant isolation as `app_tenant`, own-rows-only as `app_user`.
- Suspended organizations and venues (`status = suspended`) are not filtered here; F-PLATFORM-CONSOLE decides what suspension blocks.

**Endpoints** (all `Cache-Control: no-store`, problem+json errors, Zod schemas, in `docs/api/openapi.json`):
| Method and path | Access | Permission | Responses |
|---|---|---|---|
| `GET /api/v1/me/memberships` | user | – | 200 `{ memberships: [{ orgId, orgName, role, venues: [{ venueId, name }] }] }`, `name` as `LocalizedText`; 401 `unauthenticated` |
| `GET /api/v1/orgs/{orgId}` | tenant | `org.read` | 200 `{ orgId, name, role, venues: [{ venueId, slug, name }] }` (only the caller's venues); 401; 404 `not_found` |
| `GET /api/v1/orgs/{orgId}/venues/{venueId}` | tenant | `venue.read` | 200 `{ venueId, slug, name, timezone, defaultLocale, enabledLocales, businessDayStart }`; 401; 404 `not_found` |

- `{orgId}` and `{venueId}` are UUIDs; a malformed one is 400 `validation_failed`, not a database error.
- New problem code `forbidden` (403), with `errors.forbidden` in PL and EN. None of the three endpoints can return it yet (every role has `org.read` and `venue.read`); unit tests of the error mapping cover it.
- The existing routes get `x-access`: `health`, `auth/*` and the email-link routes `public`; `me` and `me/password` `user`. No other contract change.

## Conventions
- **Tenant isolation:** both new tables have `org_id`, RLS enabled and forced, and are in `TENANT_TABLES`; the new `app_user` policies get user-isolation tests. All access goes through `TenantUnitOfWork.runAs` or `UserUnitOfWork`. Every endpoint, old and new, is in the per-endpoint suite. No cross-tenant query: `/me/memberships` spans organizations only through RLS on the caller's own memberships.
- **Business logic in the API layer:** permission checks are in `core` and called by use cases, so pages and the API get the same answer; pages read through `application/` with the session's identity.
- **API contracts:** routes with `createRoute`, the new problem code in `problems.ts`, `pnpm api:spec`.
- **i18n:** every new string on `/app` and `errors.forbidden` in PL and EN; organization names are plain text (as stored), venue names are `LocalizedText` resolved with the fallback resolver in the page's locale.
- **Time:** `created_at` and `updated_at` from `now()`; `businessDayStart` as `HH:mm` and `timezone` as an IANA name, as the API conventions say.
- **State changes and outbox:** none. Reading memberships isn't a state change; creating them comes with F-AUTH-INVITES and F-PLATFORM-CONSOLE, which write the events.
- **GDPR:** memberships hold no PII beyond the user ID. No email or user ID in logs, URLs or problem details; the 404 for a foreign organization says nothing about whether it exists.
- **Migrations:** `0003` is written out above, forward-only, and compatible with the code currently deployed (new tables, a new unique constraint on `venues` that existing rows already satisfy).

## UI screens
- `/app` (unstyled, Stage 1): heading "Twoje organizacje"; per organization its name, the role ("Administrator" / "Personel") and the venues as a list; the empty state; the existing "Zmień hasło" and "Wyloguj". No links into venues yet: the first venue screens come with F-VENUE-LOCALES and F-STAFF-DASHBOARD. Semantic HTML, checked at phone width in PL and EN.

## Test plan
- **Unit:**
  - the permission map: every permission is granted to at least one role, `admin` has every permission, `staff` none of the admin-only ones (a table test that also documents the map);
  - `authorize`: role, venue in scope, venue outside the scope (`not_found`), admin with `all`;
  - use cases with fake units of work: a non-member gets `NotAMemberError`, a scoped staff member sees only their venues;
  - the route helper writes `x-access`; `onError` maps the three errors; every route in `createApi(fakeApiDeps())` has an access class.
- **Integration (local stack):**
  - `0003` applies on `0002`; the composite FK rejects a membership venue from another tenant; the admin check rejects `admin` with `selected`;
  - tenant-isolation tests for both tables (generated from the registry);
  - user-isolation: user A sees only their memberships, organizations and venues; a disabled membership hides the organization; a `selected` scope hides the other venues; no user context sees nothing;
  - `runAs`: member gets the actor, non-member and disabled member get `NotAMemberError`, and `app.user_id` doesn't survive into the next transaction on the same connection;
  - the per-endpoint suite (see "Scope"), checked once against real breakage: with the org check in `runAs` removed, it must fail (done locally and recorded in "Deviations", as in F-TENANT-CORE).
- **E2E:**
  - `@local`: `staff@demo.local` signs in and `/app` lists "Demo Bistro" with the role "Administrator"; `venue-staff@demo.local` sees the role "Personel" and only the demo venue;
  - `@preview`: the staging test user sees the organization prepared for it (decision 8).
- **Manual:** the Stage 1 demo steps below on the preview.

## Implementation steps
1. `feat(authz): add roles, permissions and venue scope`: `src/core/authz/` with unit tests.
2. `feat(db): add memberships`: schema, migration `0003`, policies and grants, harness registry and seed helpers, user-isolation tests.
3. `feat(db): add user context to tenant transactions`: `app.user_id` in `withTenantTransaction`, `runAs` with the membership read, the memberships repository, integration tests.
4. `feat(api): add access classes and authorization errors`: route helper, `x-access` on the existing routes, `forbidden`, error mapping, `pnpm api:spec`.
5. `feat(api): add membership and organization endpoints`: use cases, the three routes, wiring, `pnpm api:spec`.
6. `test(api): add per-endpoint cross-tenant isolation suite`: the generated suite and its manifest.
7. `feat(app): list organizations on the landing page`: `/app`, translations.
8. `feat(db): seed demo memberships`: admin and scoped staff in `pnpm db:seed`.
9. `test(e2e): cover the landing page per role`: `@local` and `@preview` specs.
10. `docs(authz): close f-auth-rbac`: ADRs (accepted with the plan, linked here), layer READMEs, README, CLAUDE.md, Stage 1 demo, FEATURES.md, deviations.

## Done when
- A signed-in member sees only their organizations and venues on `/app` and through `/api/v1`; a request with another tenant's organization or venue ID answers 404 on every tenant endpoint; a scoped staff member gets 404 for a venue outside their scope.
- The per-endpoint suite covers every route in the app and fails for an unclassified one; it failed once against a deliberately broken check (recorded in "Deviations").
- Both new tables are in the tenant registry; the catalog test is green.
- Baseline: lint, typecheck, unit, integration and E2E green in CI; "Preview E2E" green; `pnpm docs:check` green and the docs reviewer's findings handled; every new string in PL and EN; Stage 1 demo updated (automated steps marked).

## Risks and open questions
- **No open ROADMAP question blocks this feature.**
- **Staging has no tenants until F-PLATFORM-CONSOLE.** The preview E2E needs a membership for the test user. Mitigation: decision 8, a one-time SQL script you run in the staging SQL editor (in the PR).
- **`app_user` policies with subqueries** could get slow with many memberships. A user has a handful; `memberships_user_id_idx` covers the lookup. Revisit only if a profile shows it.
- **`runAs` adds one query per request.** It runs in the same transaction as the use case, on an indexed unique key; it's also what makes disabling a member take effect at once (ADR-0029).
- **The suite could pass without testing anything** (e.g. every call 404 because the route is wrong). Mitigation: the positive control with the caller's own IDs, and the broken-check run.
- **A route added without `x-access`** fails the suite, not the build. That's enough: CI runs integration tests on every PR.

## Decisions (approved 2026-12-09)
All recommendations were accepted as proposed. Decisions 1–4 and 6 are recorded in [ADR-0032](../../adr/0032-authorization-model.md), decisions 5 and 7 in [ADR-0033](../../adr/0033-tenant-addressed-api-paths.md).

1. **Roles (ADR):** recommended: two roles per organization, `admin` (every permission, every venue) and `staff` (queue work, venue-scoped). This matches the README actors and C-8 ("the admin role includes all staff permissions"). Alternative: a third role, a venue manager who configures only their venues (useful for chains, but no client has asked for it; adding an enum value later is cheap, while every permission check written now would need a third case).
2. **Permission map in code (ADR):** recommended: permissions are named capabilities in `core`, mapped from roles in one table, and never stored in the database. Initial set: `org.read`, `venue.read`, `queue.operate` (admin, staff); `venue.configure`, `queue.configure`, `staff.manage`, `stats.read` (admin). Later features use them and may add new ones in the same table. Alternative: permissions in a database table per organization (configurable roles; not needed in v1 and much harder to test).
3. **Where authorization runs (ADR):** recommended: in the application layer, inside the tenant transaction. `TenantUnitOfWork.runAs(userId, orgId, fn)` reads the active membership first and use cases call `authorize` on the actor; the Hono layer only maps errors to problems. Server Components get the same checks (CLAUDE.md: they may call `application/`), the check and the work see the same snapshot, and disabling a member takes effect on the next request. FEATURES.md's "authz middleware" becomes this error mapping plus the access classes. Alternative: a Hono middleware that checks the membership in its own transaction before the handler (doesn't protect Server Components; two transactions per request).
4. **Venue scope and RLS (ADR):** recommended: RLS stays the tenant boundary (`org_id`), and the venue scope is enforced in `authorize` and proven by the per-endpoint suite. Venue scope in RLS would also block the public and system flows that run as `app_tenant` without a user (join, outbox, cron), and a staff member seeing another venue of their own organization isn't a cross-tenant leak. This changes the F-TENANT-CORE plan's note "venue scope in policies: F-AUTH-RBAC". Alternative: venue-scoped policies that apply only when `app.user_id` is set (defence in depth, but every venue-scoped table gets a second, more complex policy).
5. **Tenant in the path (ADR):** recommended: tenant endpoints carry the organization and, where needed, the venue in the path: `/api/v1/orgs/{orgId}/…` and `/api/v1/orgs/{orgId}/venues/{venueId}/…`. Stateless, the same for cookies and Bearer clients, cacheable per URL, and the isolation suite can generate requests by swapping IDs. A non-member gets 404 `not_found`, a member without the permission 403 `forbidden`, so the API never confirms that another tenant's ID exists. Alternatives: an "active organization" header or cookie (shorter paths, but hidden state and harder to test); venue-only paths `/venues/{venueId}` with the organization looked up from the venue (needs a cross-tenant lookup per request).
6. **`app_user` reads its own memberships (ADR, with 3):** recommended: `app_user` may select its memberships and the organizations and venues they cover, so `/me/memberships` and `/app` need one user transaction. This widens ADR-0030's "rows owned by the user" to "rows the user's memberships cover", read-only. Alternative: one tenant transaction per membership (N+1, and the user's organization IDs would have to come from somewhere first) or the platform role (cross-tenant access for every signed-in request, what ADR-0030 rejected).
7. **Route access classes:** recommended: every route declares `public`, `user` or `tenant` through a helper around `createRoute`, published as `x-access` in OpenAPI; the suite reads them from the registry and fails on an unclassified route. Alternative: a separate list of routes in the test (easy to forget, nothing ties it to the route).
8. **Preview E2E data:** recommended: you run a one-time SQL script in the staging SQL editor that creates "E2E Org" with one venue and makes the staging test user its admin (the script in the PR; non-secret check: `/app` on the preview lists "E2E Org"). Alternative: `@preview` checks only the empty state, and the organization list is tested `@local` only (no staging data, but the preview never shows a real membership).
9. **Venue scope shape:** recommended: an explicit `venue_scope` (`all` | `selected`) on the membership plus `membership_venues` rows for `selected`, with composite foreign keys that carry `org_id`. "No rows" never means "all venues", and the database rejects a venue from another tenant. Alternative: a `uuid[]` of venues on the membership (no FK integrity per element).

## Deviations
Recorded during implementation; none changes an ADR.

1. **`venues_org_id_id_key` moved to the top of `0003`.** drizzle-kit emitted the unique constraint after the composite foreign key that needs it, so the generated order fails. The drift check compares the schema with the snapshot, so the order in the SQL file doesn't affect it.
2. **The isolation suite is `src/server/isolation.int.test.ts`, not `src/api/`.** It wires the real units of work into `createApi`, and only the composition root may import both `api` and `infra` (ADR-0015).
3. **Suite checked against real breakage, locally only:** with the membership check in `runAs` replaced by an admin actor for anyone, 2 of 21 tests failed (both "404 for B's organization"); with the venue scope dropped from `getVenue`'s permission check, 1 failed (the staff member outside the scope). Both changes were reverted; no commit records them.
4. **Authorization errors live in `src/application/authz/`**, not `core`: they are thrown by use cases and the unit of work, and `core` keeps `authorize`, which returns a result instead of throwing. `requirePermission` there turns the result into the error.
5. **Shared use cases for pages: `src/server/use-cases.ts`.** `/app` calls `myMemberships` from it, the same instance `api.ts` hands to `/me/memberships`.
6. **The demo tenant moved to `src/infra/db/demo-tenant.ts` and got a second venue.** Playwright can't load `seed.ts` (it uses `import.meta`), and the E2E setup now seeds memberships too. "Demo Bistro Ogród" is outside the venue staff member's scope, so the E2E spec and demo step 17 show the difference between the roles.
7. **An extra commit, `test(e2e): check organization access over the api`**: demo step 16 has a deterministic HTTP result, so it became a Playwright spec (ADR-0020) instead of a manual step.
8. **`problemResponse` moved to `src/api/schemas/problem.ts`** for the new routes; the F-AUTH-LOGIN routes keep their local helper.
9. **Until `0003` reaches staging,** `/app` on previews fails for every signed-in user, so "Preview E2E" on this PR's own preview fails for the sign-in specs too (as F-AUTH-LOGIN deviation 11). Staging is migrated when `main` is deployed (ADR-0010); then the product owner runs the setup script in [Stage 1 demo](../../demos/stage-1.md#roles-and-authorization-f-auth-rbac), and "Preview E2E" is rerun.
10. **Venue scope isn't in RLS**, as decision 4 says. The F-TENANT-CORE plan's "Out of scope" had assigned "venue scope in policies" to this feature; ADR-0032 records why it isn't.
11. **Harness shape and registries.** `seedTwoTenants` gives each tenant two venues, an admin and a staff member scoped to the first venue (not only "an admin per tenant and a second venue in tenant A"), so either tenant can be the one under test. `memberships` is only in `TENANT_TABLES`, not also in `USER_TABLES`: the generated user-table tests assume a table the tenant role can't see. The `app_user` policies on memberships, organizations and venues are proven by hand-written cases in `src/infra/db/memberships.int.test.ts` instead.
12. **The setup script was fixed after the merge.** As delivered, it ended with a check `select` and `commit`; the staging SQL editor shows only the last statement's result, so the first run answered "Success. No rows returned" although the address matched no user and no membership was created. The script now ends with the membership insert and `returning`, without `begin`/`commit`, and normalizes the address with `lower(trim(...))`. The first run is recorded in the [Stage 1 demo runs](../../demos/stage-1.md#runs).

**After merge (product owner):** once "Migrate staging" has applied `0003`, run the setup script of the Stage 1 demo (F-AUTH-RBAC section) in the staging SQL editor, rerun "Preview E2E" on the latest preview, and run demo steps 15–18. Done on 2026-12-10 (deviation 12); see the [Stage 1 demo runs](../../demos/stage-1.md#runs).
