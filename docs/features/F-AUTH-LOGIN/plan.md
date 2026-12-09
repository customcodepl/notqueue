# F-AUTH-LOGIN: Staff authentication

- **Stage:** 1 (Tenancy, auth & operator console)
- **Status:** done (2026-12-06); plan approved 2026-11-20
- **Depends on:** F-FOUND-API (done), F-FOUND-DB (done)
- **Unblocks:** F-AUTH-RBAC, and through it F-AUTH-INVITES, F-PLATFORM-CONSOLE and every staff, admin and operator endpoint
- **ADRs:** [ADR-0004](../../adr/0004-business-logic-in-own-api.md), [ADR-0005](../../adr/0005-tenant-isolation-rls.md), [ADR-0014](../../adr/0014-api-conventions.md), [ADR-0015](../../adr/0015-composition-root.md), [ADR-0018](../../adr/0018-locale-resolved-per-request-without-locale-in-url.md), [ADR-0022](../../adr/0022-database-roles-and-tenant-scoped-transactions.md); new: [ADR-0029](../../adr/0029-api-managed-sessions-and-local-jwt-verification.md) (decision 2), [ADR-0030](../../adr/0030-user-scoped-transactions.md) (decision 4), [ADR-0031](../../adr/0031-brevo-for-auth-emails.md) (decision 5)

## Goal
A staff member with an account signs in on `/login` with email and password or with an email link, stays signed in across requests and browser restarts, sees who they are on a placeholder signed-in page, and signs out. Every API request carries a verified identity (cookie session in the browser, `Authorization: Bearer` for other clients), and an unauthenticated call to a protected endpoint gets a problem+json 401. No browser code talks to Supabase.

## Scope
- **Auth port and adapter.** `AuthProvider` port in `application/ports/` (sign in with password, send an email link, exchange a link token, refresh, sign out, change password) and a Supabase Auth adapter in `infra/auth/` using `@supabase/supabase-js` server-side only (no session persistence). The vendor stays behind the port (README: roles and auth independent of the vendor).
- **Token verification.** `infra/auth/verify.ts` verifies access tokens locally against the project's JWKS (`/auth/v1/.well-known/jwks.json`, asymmetric keys, cached), checks `iss`, `aud` and `exp`, and returns an `AuthIdentity` (`userId`, `email`, session ID). No per-request call to Supabase (decision 2).
- **API middleware**, after the request ID (F-FOUND-API plan):
  - `authenticate`: reads `Authorization: Bearer` or the session cookies; with a cookie whose access token expired, it refreshes through the port and sets new cookies on the response; puts `identity` (or none) in the Hono context.
  - `requireAuth()` for protected routes: no identity gives 401 `unauthenticated`.
  - `originCheck`: unsafe methods (POST, PUT, PATCH, DELETE) authenticated by cookie must have an `Origin` matching the app's own origin, else 403 `origin_mismatch` (decision 6).
- **Endpoints** (see "Data model and API changes").
- **Profiles.** Table `app.profiles`, created on first successful sign-in; `GET /api/v1/me` reads it.
- **User-scoped transactions.** A `UserUnitOfWork` port and `withUserTransaction(userId, fn)` that set `app.user_id` transaction-locally under a new role `app_user` (decision 4). F-AUTH-RBAC adds the user to tenant transactions too.
- **Server Components.** `src/server/session.ts`: `getAuthContext()` reads the cookies through the same verifier, so pages get the same identity as the API (ADR-0015 follow-up). It never refreshes or writes cookies; a page with an expired token redirects through `/api/v1/auth/refresh`.
- **Screens** (unstyled default components, as ROADMAP Stage 1 says; all copy in PL and EN): `/login`, `/login/check-email`, `/account/password`, and a placeholder signed-in page `/app` (who is signed in, "Sign out").
- **Supabase Auth configuration** in `supabase/config.toml` (local) and, by the product owner, in both hosted projects:
  - public sign-up off;
  - email confirmations on;
  - minimum password length 10, required character classes letters and digits;
  - email OTP expiry 15 minutes;
  - site URL and redirect allow-list per environment;
  - custom EU SMTP (decision 5);
  - email templates in PL and EN for the sign-in link and the reset link.
- **Seed and test users.** `pnpm db:seed` also creates a local staff user (`staff@demo.local`), with its password printed by the seed. Preview E2E signs in with a dedicated staging user from GitHub secrets (decision 8).
- **Secrets and env.** New in `.env.example` and the README secrets table:
  - `SUPABASE_URL`: not secret.
  - `SUPABASE_PUBLISHABLE_KEY`: not secret, server-side use only.
  - `SUPABASE_SECRET_KEY`: secret. Used only by the seed and by the E2E setup that resets the test user's password, never by the request path.
  - `E2E_STAFF_EMAIL` and `E2E_STAFF_PASSWORD`: GitHub environment secrets for Preview E2E.
  - `APP_ORIGIN`: the app's origin for the Origin check and redirect URLs; preview URLs are derived from `VERCEL_URL`.

What later features need from this one:
- **F-AUTH-RBAC:** `AuthIdentity` in the Hono context and in `getAuthContext()`, `requireAuth()`, `app.user_id` and a user ID it can put into tenant transactions.
- **F-AUTH-INVITES:** the port's "send link" and "set password" operations and the callback route, which can carry an invite type; account creation from an invite goes through the port with the secret key.
- **F-PLATFORM-CONSOLE:** a signed-in identity to check against the platform admin list.
- **F-FOUND-I18N:** `profiles.locale` as the staff member's saved locale (null until chosen).

## Out of scope
| Item | Feature that delivers it |
|---|---|
| Memberships, roles, venue scope, authorization checks, user context in tenant transactions | F-AUTH-RBAC |
| Inviting staff, accepting an invitation, first password | F-AUTH-INVITES |
| Platform admin role and operator console | F-PLATFORM-CONSOLE |
| Login and account screens in the design system | F-DESIGN-SYSTEM (restyles Stage 1 screens) |
| Editing display name and locale from a profile screen | F-I18N-CUSTOMER-LOCALE or a later staff-profile feature; the columns exist here |
| Host-stand device mode (shared tablet with quick user switch or PIN) | Not in v1 (decision 1); revisit with the first client |
| Rate limits beyond Supabase Auth's, bot protection | F-ABUSE-PROTECT, F-SEC-HARDENING |
| Full CSRF and security headers review | F-SEC-HARDENING (this feature adds the Origin check it needs now) |
| Disabling a staff member | F-STAFF-MGMT (membership-based, so it takes effect on the next request) |

## Affected modules
- **core:** `auth/identity.ts` (`UserId` brand, `AuthIdentity`), password policy constants shared with the UI hint.
- **application:** ports `auth-provider.ts`, `user-unit-of-work.ts`; use cases `auth/sign-in-with-password`, `auth/send-sign-in-link`, `auth/complete-email-link`, `auth/sign-out`, `auth/change-password`, `auth/get-me` (profile upsert on first sign-in lives in sign-in and link completion).
- **infra:** `auth/supabase-auth.ts` (adapter), `auth/verify.ts` (JWKS), `auth/env.ts`; `db/schema/profiles.ts`, `db/user-transaction.ts`, migration `0002`; seed user.
- **api:** `middleware/authenticate.ts`, `middleware/require-auth.ts`, `middleware/origin-check.ts`, `routes/auth.ts`, `routes/me.ts`, `session-cookies.ts`; new problem codes; `docs/api/openapi.json`.
- **app:** `/login`, `/login/check-email`, `/account/password`, `/app`, a redirect in `/app/layout.tsx` when signed out.
- **server:** `session.ts` (`getAuthContext`), wiring of the auth adapter and `UserUnitOfWork` in `api.ts` and `units-of-work.ts`.
- **i18n:** `auth.*` and `errors.*` keys in `pl.json` and `en.json`.
- **Repo config:** `supabase/config.toml`, `.env.example`, README secrets table, dependency-cruiser rules (`infra/auth` only from `src/server`), Playwright auth setup.

## Data model and API changes
**Migration `0002_profiles.sql`**, generated plus hand-written parts, as in `0001`:
- Role `app_user` (`nologin`), created if missing; `notqueue_api` gets `grant app_user to notqueue_api with set true, inherit false` (ADR-0022 pattern).
- Function `app.current_user_id()`: `nullif(current_setting('app.user_id', true), '')::uuid`, with `EXECUTE` granted to `app_user`.
- Table `app.profiles`:
  - `user_id uuid primary key references auth.users(id) on delete cascade`;
  - `display_name text null`, at most 80 characters (check);
  - `locale text null`: checked in code against the supported locales, not in SQL (as F-TENANT-CORE decision 5);
  - `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()`, with the `updated_at` trigger from `0001`.
- RLS enabled and forced. Policies for `app_user`: `select`, `insert` and `update` where `user_id = app.current_user_id()`; no `delete` (the cascade from `auth.users` removes rows). No policy for `app_tenant` or `app_platform` yet: F-AUTH-RBAC and F-PLATFORM-CONSOLE add what they need.
- Grants: `usage on schema app` and `select, insert, update on app.profiles` to `app_user`. Nothing to `anon` or `authenticated`.
- `profiles` is a user table, not a tenant table (no `org_id`), so it isn't added to the tenant registry. The harness catalog test gets an explicit list of user-scoped tables and a new user-isolation test (see "Test plan").

**Endpoints** (all `Cache-Control: no-store`, problem+json errors, Zod schemas, in `docs/api/openapi.json`):
| Method and path | Auth | Request | Responses |
|---|---|---|---|
| `POST /api/v1/auth/sign-in` | none | `{ email, password }` | 204 and session cookies; 401 `invalid_credentials`; 403 `email_not_confirmed`; 429 `rate_limited` |
| `POST /api/v1/auth/email-link` | none | `{ email, locale }` | 202 always, whether or not the address has an account (no enumeration); 429 `rate_limited` |
| `GET /api/v1/auth/callback` | none | query `token_hash`, `type` (`magiclink`, `recovery`), optional `next` (same-origin path only) | 303 to `next` (default `/app`, recovery: `/account/password`) with cookies; 303 to `/login?error=link_invalid` on an expired or used link |
| `POST /api/v1/auth/refresh` | refresh cookie | none; optional `next` query | 303 back to `next` with new cookies, or to `/login` |
| `POST /api/v1/auth/sign-out` | cookie or Bearer | none | 204, cookies cleared, refresh token revoked |
| `POST /api/v1/auth/password-reset` | none | `{ email, locale }` | 202 always; 429 `rate_limited` |
| `PUT /api/v1/me/password` | cookie or Bearer | `{ password }` | 204; 400 `validation_failed` (policy); 401 `unauthenticated` |
| `GET /api/v1/me` | cookie or Bearer | none | 200 `{ userId, email, displayName, locale }`; 401 `unauthenticated` |

**Session cookies:**
- `nq_at` (access token) and `nq_rt` (refresh token).
- Both `HttpOnly`, `Secure` (except on `http://127.0.0.1`), `SameSite=Lax`, `Path=/`. Host-only (no `Domain`), and on HTTPS named with the `__Host-` prefix.
- `nq_at` lives for the token lifetime; `nq_rt` for 30 days (decision 3).
- The email address appears only in the `/me` response body, never in cookies, URLs, logs or Sentry.

**New problem codes**, each with `errors.<code>` in PL and EN: `unauthenticated` (401), `invalid_credentials` (401), `email_not_confirmed` (403), `origin_mismatch` (403), `rate_limited` (429), `auth_unavailable` (503, the provider is down).

## Conventions
- **Tenant isolation:** no tenant data here. `profiles` is user-scoped through RLS on `app.current_user_id()`, reached only through `UserUnitOfWork`; the runtime role still has no privileges of its own. The new endpoints don't read tenant data; F-AUTH-RBAC brings them into the per-endpoint cross-tenant suite.
- **Business logic in the API layer:** sign-in, link and reset flows run in use cases behind `/api/v1`; pages only post forms and render. No `@supabase/*` import outside `src/infra/auth/` (dependency-cruiser rule).
- **API contracts:** routes with `createRoute`, problem codes in `problems.ts`, `pnpm api:spec` updated.
- **i18n:** every string on the four screens and every new error code in PL and EN; the email templates exist in both languages and the link carries the locale chosen on `/login`.
- **Time:** token expiry is checked against the injected `Clock` in `verify.ts`; `created_at` and `updated_at` come from `now()` in the database.
- **GDPR:**
  - no email, token or user ID in logs, URLs, Sentry or the outbox; the scrubber already drops cookies and auth headers, and a test checks both new cookie names;
  - only email, password hash (in Supabase Auth) and optional display name are stored;
  - the SMTP provider is a new subprocessor for F-LEGAL-DOCS.
- **State changes and outbox:** none. Sign-in isn't a domain state change; auditing sign-ins is out of scope (F-AUDIT-LOG covers admin and operator actions).
- **UI:** unstyled Stage 1 screens, but semantic HTML, labels, visible focus, error messages linked with `aria-describedby`, ≥ 44 px targets; checked at phone and desktop width in PL.

## UI screens
Unstyled (ROADMAP Stage 1: aligned with the design system in F-DESIGN-SYSTEM). Copy follows DESIGN.md content fundamentals.
- `/login`: email, password, "Zaloguj się"; a second form "Wyślij link do logowania" (email only); "Nie pamiętasz hasła?" sends the reset link; language switch; errors from `?error=` and from the API.
- `/login/check-email`: "Sprawdź skrzynkę", the address masked (`m•••@example.com`), resend after 60 s.
- `/account/password`: set a new password (after a reset link, or when signed in), with the policy hint.
- `/app`: placeholder: "Zalogowano jako …", "Wyloguj". F-AUTH-RBAC and later features replace it with the real landing page.

## Test plan
- **Unit:**
  - `verify.ts` with a local JWKS and keys made in the test: valid, expired (fake clock), wrong issuer, wrong audience, unknown `kid`, `alg: none`;
  - cookie building and parsing (flags, `__Host-` prefix on HTTPS);
  - the Origin check;
  - the `next` sanitizer (rejects `//evil.com`, absolute URLs, `/api/...`);
  - use cases with a fake `AuthProvider` (profile created once, no enumeration in the link and reset responses).
- **API:** every route through `createApi(fakeApiDeps)`: status codes, cookies set and cleared, 401 on `/me` without identity, Bearer accepted, refresh on an expired cookie, problem+json shapes; `docs/api/openapi.json` matches.
- **Integration (local Supabase stack, real Auth):**
  - sign in the seeded user through the adapter, verify its token against the local JWKS;
  - the email link: request it, read it from the local mail catcher (Inbucket, port 54324), complete it;
  - sign-out revokes the refresh token;
  - `profiles` RLS: user A can't read or update B's row; no context sees nothing; `notqueue_api` alone gets `permission denied`;
  - the catalog test knows `profiles` as user-scoped.
- **E2E (Playwright):**
  - sign in with a password and sign out (`@local` against the seeded user, `@preview` against the staging test user); `/app` redirects to `/login` when signed out; an unknown password shows the error in PL;
  - the email-link flow `@local` only (needs the mail catcher).
- **Manual:**
  - the email link and the reset link on a real phone, with a real inbox, on the preview: PL and EN templates, the sender address and SPF/DKIM pass;
  - the session survives closing the browser;
  - sign-out on one device leaves the other signed in.

## Implementation steps
1. `feat(auth): add identity types and auth provider port`: `core/auth`, `application/ports/auth-provider.ts`, `user-unit-of-work.ts`, problem codes and messages.
2. `feat(db): add profiles table and user transactions`: migration `0002`, schema, `withUserTransaction`, user-isolation integration tests, catalog test update.
3. `feat(auth): add supabase auth adapter and jwks verification`: `infra/auth`, `config.toml`, env parsing, seed user, adapter integration tests, dependency-cruiser rule.
4. `feat(api): add authentication middleware`: `authenticate`, `requireAuth`, `originCheck`, session cookies, wiring in `src/server/api.ts`.
5. `feat(api): add sign-in, sign-out and me endpoints`: use cases and routes for password sign-in, sign-out, refresh, `/me`; `pnpm api:spec`.
6. `feat(api): add email link and password reset`: email-link, callback, password-reset, `PUT /me/password`; mail-catcher integration test.
7. `feat(app): add login and account screens`: `/login`, `/login/check-email`, `/account/password`, `/app`, `getAuthContext()`, translations.
8. `test(e2e): add sign-in specs`: Playwright auth setup, `@local` and `@preview` specs, GitHub secrets wired in the Preview E2E workflow.
9. `docs(auth): close f-auth-login`: README (secrets table, auth section), stage 1 demo steps, FEATURES, ROADMAP question 5, plan deviations.

## Done when
- A seeded or staging staff user signs in with a password and with an email link, sees `/app`, closes and reopens the browser still signed in, and signs out; `/api/v1/me` answers 401 after sign-out.
- A request with a forged, expired or other-project token gets 401; a cookie-authenticated POST from another origin gets 403.
- No browser bundle contains `@supabase/*` or the Supabase URL (checked in the build output by a test).
- Profiles RLS is proven by the integration suite; the catalog test covers the new table.
- Baseline: lint, typecheck, unit, integration and E2E green in CI; "Preview E2E" green; `pnpm docs:check` green and the docs reviewer's findings handled; every new string in PL and EN; Stage 1 demo script updated with the sign-in steps (automated ones marked).

## Risks and open questions
- **ROADMAP question 5 (shared devices):** answered by decision 1 (individual accounts in v1).
- **Hosted projects must use asymmetric JWT signing keys** for local JWKS verification. Projects created in 2026 should have them by default; the product owner confirms in Project Settings → JWT Keys before step 3, otherwise rotates to an asymmetric key (click steps in the step 3 commit).
- **Email deliverability:** an email link that lands in spam blocks sign-in. Mitigation: a custom SMTP provider with SPF and DKIM on a domain we control. The domain is still open (it's also a placeholder on the QR poster), so until then the sender uses the provider's shared domain on staging, and production waits for the domain (decision 5).
- **Preview URLs change per PR**, but the Supabase redirect allow-list is per project. Mitigation: the callback is our own route on the API (`/api/v1/auth/callback`), and the email link points at the preview's origin through the `redirect_to` we send. The staging allow-list takes a wildcard for `https://notqueue-*-not-queue.vercel.app/**` (the team slug, confirmed after the merge, is `not-queue`).
- **Refresh races:** two parallel requests with an expired access token can both refresh; with rotation on, the second gets a reused-token error. Mitigation: the 10 s `refresh_token_reuse_interval` already allows that window; a test covers two parallel refreshes.
- **Account enumeration** through sign-in timing or messages. Mitigation: one generic `invalid_credentials`, 202 for links and resets.

## Decisions (approved 2026-11-20)
All recommendations were accepted. Decision 5: the product owner chose **Brevo** (free plan to start: 300 emails a day; whether it adds Brevo branding to transactional emails is checked when the account is created).

1. **Shared devices (ROADMAP question 5):** recommended: individual accounts only in v1. A tablet stays signed in (30-day refresh cookie); staff switch by signing out and in; the email link makes that quick without typing a password. A host-stand device mode (shared session, PIN per person) waits for the first client's feedback. Alternative: a device mode now (more work in auth, RBAC and audit, and a weaker audit trail).
2. **Sessions and verification (ADR):** recommended: the browser never talks to Supabase. Our API signs users in server-side and keeps the tokens in HttpOnly cookies; other clients use `Authorization: Bearer` with the same Supabase access token. Tokens are verified locally against the project's JWKS. Alternatives: `@supabase/ssr` with supabase-js in the browser (the standard Supabase pattern, but browser code calls Supabase, against ADR-0004, and tokens become readable by scripts); calling Supabase `getUser()` on every request (instant revocation, but a network round trip per request).
3. **Token lifetimes:** recommended: access token 1 hour (the Supabase default), refresh cookie 30 days with rotation. Disabling a staff member takes effect at once anyway, because F-AUTH-RBAC checks memberships on every request. Alternative: a 15-minute access token (more refreshes, little gain while memberships are checked per request).
4. **User-scoped database access (ADR):** recommended: a third role `app_user` with `app.user_id` set transaction-locally, reached only through `UserUnitOfWork`, for tables that belong to a person rather than a tenant (profiles now). This extends ADR-0022 without changing it; F-AUTH-RBAC sets `app.user_id` in tenant transactions as well. Alternative: read profiles through `app_platform` (no new role, but operator-level access for every signed-in request).
5. **Email provider for auth emails (ADR):** recommended: an EU-owned provider with EU data processing, used as Supabase Auth's custom SMTP and later by F-AUTH-INVITES. Candidates: Brevo or Mailjet (both France). The product owner picks one, creates the account and adds it to the subprocessor list in F-LEGAL-DOCS; the free tiers cover v1 volumes. Alternatives: Amazon SES in `eu-central-1` (cheap, but US-owned like Vercel and Supabase, ADR-0003); Supabase's built-in mailer (rate-limited, not for production).
6. **CSRF protection now:** recommended: `SameSite=Lax` cookies plus an Origin check on unsafe cookie-authenticated requests, added here because cookie sessions start here. F-SEC-HARDENING reviews it. Alternative: CSRF tokens (more moving parts, no extra protection for same-origin JSON APIs with an Origin check).
7. **Password reset and policy:** recommended: include a reset by email link (recovery type) and a change-password screen; minimum 10 characters with letters and digits, no forced rotation. Alternative: email link only, no passwords (simpler, but every sign-in needs the inbox, which is awkward on a shared tablet).
8. **E2E on previews:** recommended: a dedicated staging user `e2e-staff@…` whose credentials are GitHub environment secrets, signed in by the Playwright setup; its password is reset by the setup with the secret key before each run. Alternative: run sign-in E2E `@local` only (no secrets, but the preview's real Auth configuration goes unchecked).

## Deviations
Two decisions were changed by the product owner on 2026-12-06, during step 8 (items 1 and 2). The rest are implementation findings; none changes an ADR.

1. **Decision 8, without the secret key.** The "Preview E2E" job runs code from any branch, so it must not hold the staging project's secret key. The staging test user is created once by hand, and the specs only sign in. `E2E_STAFF_EMAIL` and `E2E_STAFF_PASSWORD` are repository secrets, not `staging` environment secrets, which would also hand the job the database URL. `SUPABASE_SECRET_KEY` is gone from `.env.example`, the README and the code: the seed and the E2E setup use the local stack's fixed key.
2. **E2E runs on the local Supabase stack, in CI too.** The "Build and E2E" job starts the stack and migrates it, then runs Playwright from its image with `docker run --network host`. `e2e/local-setup.ts` checks the stack and creates the demo staff user. The E2E server uses the local database, so the `@local` health spec checks 200 instead of 503 (the 503 path stays unit-tested). E2E serves on `127.0.0.1:3100`, which is in the Auth redirect allow-list.
3. **No `@supabase/supabase-js`.** The adapter calls the Supabase Auth REST API with `fetch`: `auth-js` keeps a client-side session, and `updateUser` needs one stored. It is stateless, which also suits serverless functions. The dependency-cruiser rule keeps `src/infra/auth/` reachable only from `src/server/`.
4. **No `APP_ORIGIN`.** The Origin check and the callback URL in email links use the origin of the request: the protocol of the request URL with the `Host` header (`src/api/request-origin.ts`). `next dev` and `next start` put `localhost` in the request URL, so a page opened on `127.0.0.1` looked cross-origin until the `Host` header was used. Supabase Auth's redirect allow-list limits which origins get links.
5. **`GET /api/v1/auth/refresh`**, not POST: pages reach it through a redirect.
6. **The callback takes no `next`.** The link goes to `/app`, or to `/account/password` after a reset. A sign-in link from `/login?next=…` therefore lands on `/app`; password sign-in still honours `next`.
7. **One bilingual email per type** (`supabase/templates/magic-link.html` and `recovery.html`) instead of one per locale: Supabase Auth has one template per type and project. Link requests still carry `locale`, which the adapter doesn't use yet; it is there for per-locale emails later.
8. **Mailpit, not Inbucket**, is the local stack's mail catcher (same port, 54324). CI no longer excludes `kong` and `mailpit` when it starts the stack.
9. **Forms post with `method="post"` and stay disabled until hydration.** Before hydration a click submitted the login form natively as a GET, which put the password in the URL. `next.config.ts` also allows `127.0.0.1` as a dev origin, or `next dev` blocks its client scripts there.
10. **File layout:**
    - `requireAuth` lives in `middleware/authenticate.ts`, not `require-auth.ts`.
    - The use cases are `auth/sign-in.ts`, `auth/email-links.ts` (link, reset and completion), `auth/sign-out.ts`, `auth/change-password.ts` and `auth/get-me.ts`.
    - Link routes are in `routes/email-links.ts`.
    - The demo staff account is in `infra/auth/demo-staff.ts`: Playwright can't load `seed.ts`, which uses `import.meta`.
    - Screen messages use the namespaces `login`, `checkEmail`, `accountPassword` and `staffHome` instead of `auth.*`.
    - The browser-bundle check is a Playwright spec (`e2e/bundle.spec.ts`) that reads the build E2E serves.
11. **Until `0002` reaches staging,** previews can't create profiles, so password sign-in on a preview answers 500. Staging is migrated only when `main` is deployed (ADR-0010), so the sign-in spec on this PR's own preview can't pass before the merge.
12. **Hosted Auth settings (after the merge, 2026-12-09).** The team slug in preview URLs is `not-queue`, so the staging allow-list is `https://notqueue-*-not-queue.vercel.app/**`. Supabase allows editing email templates only with custom SMTP on, so production has neither the templates nor Brevo until the product domain exists. On staging, Brevo rewrites the sender to its shared domain (`brevosend.com`), as ADR-0031 expected; SPF, DKIM and DMARC pass. This follows ADR-0031 ("production sending waits for the product domain"): Supabase's default mailer stays on in production but reaches only the project team's own addresses, so no ADR changes.
