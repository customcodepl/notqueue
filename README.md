# notqueue

A multi-tenant SaaS for virtual queues and waitlists. Venues such as restaurants, car service shops and other service businesses use it to let customers wait without standing in line.

> Status: pre-1.0. See [Progress](docs/FEATURES.md#progress) and [docs/ROADMAP.md](docs/ROADMAP.md).

## Who it's for

| Actor | What they do |
|---|---|
| **End customer** (no account, usually on a phone) | Scans a QR code or opens a link, joins the queue, watches their live position and ETA, can leave the queue |
| **Venue staff** | Watches the queue live, calls customers, marks them served or no-show, adds walk-ins |
| **Venue admin** | Configures the venue (opening hours, queues, service types, languages) and manages staff accounts |
| **Platform operator** | Creates and manages tenants (organizations and their venues) |

A queue entry is generic. It is either a **party** (party size, e.g. a restaurant table) or a **service request** (service type, e.g. a tire change).

## Version 1.0

**In scope**
- Public join page and a live status page (mobile-first) showing position, ETA, "you're called" and leave.
- Real-time staff dashboard: call, call next, recall, served, no-show, remove, walk-ins.
- Venue admin: opening hours and exceptions, queues and service types, languages, staff management, printable QR poster.
- Operator console: organizations, venues, first-admin invitations.
- Multi-language from day one. The full UI is translatable (PL and EN at launch). Customers choose their language, the venue sets the default, and venue content (e.g. service names) has per-language versions.
- A pluggable notification layer. In v1 the status page is the only real channel.

**Out of scope for 1.0** (the architecture must not block these): SMS, table or time-slot reservations, payments and billing, native mobile apps, external integrations.

## Tech stack

| Area | Choice | Why |
|---|---|---|
| Framework | Next.js (App Router), TypeScript, Tailwind CSS | Decided; one codebase for UI and API |
| UI foundation | shadcn/ui-style components (`class-variance-authority`, `tailwind-merge`, `radix-ui` where a primitive is needed), Lucide icons, self-hosted Inter | Components we own, on the DESIGN.md tokens; no third-party asset CDNs ([ADR-0024](docs/adr/0024-ui-foundation-shadcn-and-two-layer-tokens.md), [ADR-0025](docs/adr/0025-self-hosted-fonts-and-ui-assets.md)) |
| Hosting | Vercel (Hobby now, Pro before the first client), functions in `fra1` | No ops work, preview deploy per PR, EU region ([ADR-0002](docs/adr/0002-hosting-and-database.md); Hobby for now: [ADR-0010](docs/adr/0010-deploy-pipeline-without-staging-deployment.md)) |
| Database | Supabase Postgres (`eu-central-1`; Free now, Pro before the first client) | Managed Postgres with RLS, same region as compute, self-hostable ([ADR-0002](docs/adr/0002-hosting-and-database.md)) |
| ORM | Drizzle + node-postgres over the Supavisor transaction pooler | SQL-first, light on serverless, RLS policies and roles declared in schema ([ADR-0013](docs/adr/0013-database-access-with-node-postgres.md)) |
| Auth | Supabase Auth (staff, admins, operator) | Included, EU-hosted, JWTs usable by future native apps |
| Roles | Own `memberships` table plus a permission map in code | Portable, testable, independent of the auth vendor |
| API | Hono + `@hono/zod-openapi`, mounted at `/api/v1` | REST and an OpenAPI spec for mobile and integrations; can run standalone later ([ADR-0004](docs/adr/0004-business-logic-in-own-api.md)) |
| Validation | Zod | One schema for the API, forms and OpenAPI |
| Real-time | Supabase Realtime Broadcast ("changed" signal → refetch via API) | Works with serverless, no PII on the wire, logic stays in the API ([ADR-0007](docs/adr/0007-realtime-changed-signal.md)) |
| i18n | next-intl (ICU messages) | Built for the App Router, handles Polish plurals |
| Date & time | `date-fns` + `@date-fns/tz` for timezone arithmetic; `Intl` via next-intl for display | Small and tree-shakeable (customer JS budget); Temporal can replace it once browser support allows |
| Background jobs | Outbox table + Next.js `after()` + Vercel Cron | Reliable delivery with no extra vendor ([ADR-0006](docs/adr/0006-transactional-outbox.md)) |
| Testing | Vitest (unit, and integration on the Supabase local stack), Playwright (E2E) | Fast, real RLS and Supabase roles, and covers multi-browser realtime scenarios ([ADR-0012](docs/adr/0012-integration-tests-on-supabase-local-stack.md)) |
| Tooling | Node 24, pnpm, ESLint + Prettier, dependency-cruiser (layer boundaries), commitlint + husky (Conventional Commits) | Strict, automated checks that keep the layering and commit history consistent |
| CI/CD | GitHub Actions + Vercel Git integration | Gated DB migrations, then deploy |
| Monitoring | Sentry (EU host), uptime checks | Error tracking with PII scrubbing |
| SMS (v1.1) | SMSAPI.pl behind a channel adapter | Cheap, with good deliverability in Poland; Twilio as an international fallback |

## Architecture overview

- **Multi-tenancy.** The tenant is an **Organization**, which owns **Venues**, which own **Queues**. All tables share one schema and every tenant row has an `org_id`. See [ADR-0005](docs/adr/0005-tenant-isolation-rls.md).
  - Isolation is enforced twice: by application-level scoping and by Postgres **Row-Level Security**. The API connects as `notqueue_api`, a role with no privileges of its own, and each transaction switches to `app_tenant` with a transaction-local tenant context ([ADR-0022](docs/adr/0022-database-roles-and-tenant-scoped-transactions.md)).
  - Operator access uses a separate role, `app_platform`, reachable only from the `platform` module. Every platform transaction names its actor (an operator or a system job) and must record an audit entry, or it rolls back ([ADR-0035](docs/adr/0035-every-platform-transaction-is-audited.md)).
  - Tables live in a schema (`app`) that is not exposed through Supabase's Data API.
- **API layer.** All business logic lives in our own versioned REST API (`/api/v1`). Clients never query Supabase directly. See [ADR-0004](docs/adr/0004-business-logic-in-own-api.md).
  - The layering is `core` (pure domain) → `application` (use cases) → `infra` (DB, realtime, channels) → `api` / `app` (HTTP, UI).
  - The design system lives in `src/ui/`: base components on the DESIGN.md tokens, which only `app` uses ([F-DESIGN-SYSTEM](docs/features/F-DESIGN-SYSTEM/plan.md)).
  - A composition root (`src/server/`) creates the `infra` adapters and hands them to the use cases and the API, so `api` and `app` never import `infra` ([ADR-0015](docs/adr/0015-composition-root.md)).
  - The web UI uses the same API that native apps and integrations will use.
- **Authentication.** Staff, admins and the operator have individual Supabase Auth accounts: email and password, or a one-time email link; a forgotten password is reset by email link ([F-AUTH-LOGIN](docs/features/F-AUTH-LOGIN/plan.md)).
  - The browser never talks to Supabase. The API signs users in server-side and keeps the tokens in HttpOnly, `SameSite=Lax` cookies (`__Host-` prefix on HTTPS), refreshing an expired access token on the next request; other clients send `Authorization: Bearer` with the same token. Tokens are verified locally against the project's JWKS ([ADR-0029](docs/adr/0029-api-managed-sessions-and-local-jwt-verification.md)).
  - Unsafe requests with session cookies must come from the app's own origin. Server Components read the same session through `src/server/session.ts`.
  - Data that belongs to a person rather than a tenant (`profiles`) is reached as the role `app_user` with a transaction-local user ID ([ADR-0030](docs/adr/0030-user-scoped-transactions.md)); `app_user` also reads, read-only, the person's own memberships and the organizations and venues those cover, and the person's own `platform_admins` row ([ADR-0032](docs/adr/0032-authorization-model.md)).
  - Sign-in and reset emails go through Brevo as Supabase Auth's custom SMTP ([ADR-0031](docs/adr/0031-brevo-for-auth-emails.md)): on staging now, on production once the product domain exists (F-RELEASE-READINESS).
  - Staff join an organization by invitation ([F-AUTH-INVITES](docs/features/F-AUTH-INVITES/plan.md)): an admin invites an email with a role and venue scope; the link (`/invite#o=<orgId>&t=<token>`, valid 7 days, stored hashed) lets the invitee set a password or sign in, and accepting creates the membership ([ADR-0036](docs/adr/0036-invitation-tokens-addressed-by-organization.md)). The app sends invitation emails itself over SMTP (Brevo hosted, Mailpit locally; [ADR-0037](docs/adr/0037-app-sent-staff-emails-over-smtp.md)) and creates the invitee's account with the Supabase secret key behind the `AuthAdmin` port ([ADR-0038](docs/adr/0038-supabase-secret-key-in-the-request-path.md)).
- **Authorization.** Each user has at most one membership per organization, with a role (`admin` or `staff`), a venue scope and a status; permissions are a map in code ([ADR-0032](docs/adr/0032-authorization-model.md)).
  - Use cases check them inside the tenant transaction, which reads the caller's active membership first, so pages and the API make the same decisions and a disabled member loses access on the next request.
  - Tenant endpoints carry the organization in the path (`/api/v1/orgs/{orgId}/…`); a non-member gets 404. Every route declares its access class (`public`, `user`, `tenant` or `platform`), and a suite generated from the route list proves that no endpoint returns another tenant's data ([ADR-0033](docs/adr/0033-tenant-addressed-api-paths.md)).
  - The platform operator is a user listed in `app.platform_admins`, which only SQL writes ([ADR-0039](docs/adr/0039-platform-admins-and-platform-access-class.md)). The operator console (`/platform`, API under `/api/v1/platform/…`) creates an organization with its first venue and an invitation for its first admin, suspends and reactivates organizations and venues, and sets each organization's retention days ([F-PLATFORM-CONSOLE](docs/features/F-PLATFORM-CONSOLE/plan.md)). Anyone else gets 404 from it, and every operator transaction checks the operator again and records an audit entry.
  - A suspended organization's members get 403 `organization_suspended` from its tenant endpoints, and its invitations can't be previewed or accepted; they still sign in and see it marked as suspended ([ADR-0041](docs/adr/0041-suspension-answers-403-everywhere.md)).
- **Audit log.** Admin and operator actions are recorded in an append-only table, `app.audit_events`, in the same transaction as the action ([ADR-0034](docs/adr/0034-append-only-audit-log-written-in-the-action-transaction.md)).
  - Use cases record through `ctx.audit`; the unit of work sets the actor, so a use case can't record in someone else's name.
  - An entry holds the actor's user ID or job name, the action, its target and a payload of IDs and enums: no customer PII, no IP address.
  - Tenants may only insert their own members' entries; the operator reads the log. No role can update or delete an entry, the owner included (a trigger).
- **Real-time.** State changes write domain events to an **outbox** in the same transaction. See [ADR-0006](docs/adr/0006-transactional-outbox.md) and [ADR-0007](docs/adr/0007-realtime-changed-signal.md).
  - A dispatcher sends a small "changed" broadcast to Supabase Realtime: a private channel per venue for staff and a public channel per queue for customers.
  - Clients refetch through the API. Polling and refetch-on-focus are the fallback.
- **i18n.**
  - UI strings: per-locale message catalogs.
  - Venue content: `LocalizedText` JSON (`{"pl": "...", "en": "..."}`) that falls back to the venue default.
  - Customer locale resolution: explicit choice → browser language (if the venue enables it) → venue default. The locale is stored on the entry so future notifications use it.
  - The locale is never in the URL; it's resolved per request, so pages render per request ([ADR-0018](docs/adr/0018-locale-resolved-per-request-without-locale-in-url.md)).
  - Times are shown in the venue's timezone.
- **Notification layer.** Domain events (joined, called, near front, served…) go to the outbox, then a notification policy, then pluggable `NotificationChannel` adapters, and every delivery is logged.
  - v1 channels: status page (realtime), plus `log` and `fake_sms` for tests.
  - Adding SMS, email or push means adding an adapter, not rewriting anything.

- **Time handling.**
  - All instants are stored in UTC (`timestamptz`) and set by the database clock. The API exchanges ISO 8601 UTC strings and includes `serverTime` so clients don't depend on the phone's clock.
  - Each venue has an IANA timezone. Everything shown to people is formatted in that timezone.
  - Opening hours are local wall-clock times, so DST changes don't shift them.
  - A venue's day is a **business day** starting at a configurable hour (default 04:00), so a bar open 18:00–02:00 keeps one ticket sequence for the night.
  - The domain gets time from an injected `Clock`, which makes the state machine and ETA deterministic in tests.

## Data residency & GDPR

- All data is stored and processed in the EU: Vercel `fra1`, Supabase `eu-central-1`, Sentry EU, Brevo (France) for auth and invitation emails. US-owned providers are covered by DPAs and SCCs/DPF; see [ADR-0003](docs/adr/0003-eu-regions-of-us-providers.md) for the rationale and the portability exit.
- Each venue's organization is the **data controller**; the platform is the **processor**. We provide a DPA, a subprocessor list and a privacy notice template.
- **Minimization:** each venue chooses which contact fields are required, optional or hidden. No PII appears in realtime payloads, URLs, logs or error reports.
- **Retention:** customer PII is anonymized automatically after a per-organization period (default 30 days, set by the operator between 1 and 365). Anonymized statistics are kept. The audit log holds no customer PII, but it holds staff user IDs; its retention period is still open (ROADMAP question 21).
- Each venue's consent text version and timestamp are recorded per entry. There are tools for data export and erasure requests.
- End customers have no account. Access to an entry uses an unguessable token, and only its hash is stored ([ADR-0008](docs/adr/0008-hashed-entry-tokens.md)).

## Future extensions

- **SMS notifications** (v1.1) through a new channel adapter and an opt-in consent.
- **Email and Web Push** as further channel adapters.
- **Native mobile apps** consuming the existing `/api/v1` with Supabase Auth JWTs.
- **Integrations** with external systems: per-tenant API keys and outgoing webhooks fed from the outbox.
- **Table and time-slot reservations**: `resources` and `bookings` entities that can convert into queue entries.
- **Payments and client billing**: subscriptions and plans on the organization, plus SMS usage metering.

## Development

Requires Node 24 (see `.nvmrc`), corepack and Docker (local Supabase stack).

```
corepack enable
pnpm install                                  # also installs the commit-msg hook
pnpm exec playwright install chromium webkit  # once, for E2E
pnpm db:start && pnpm db:migrate              # local Supabase stack with the app schema (Auth, Postgres, Mailpit)
pnpm db:seed                                  # optional: one demo tenant, admin staff@demo.local, venue staff venue-staff@demo.local and operator operator@demo.local, password notqueue-demo-1
pnpm dev                                      # http://localhost:3000, API at /api/v1 (health: /api/v1/health)
pnpm check                                    # every check and test (list in CLAUDE.md "Commands")
pnpm docs:map                                 # docs mapped to this branch's changes (a hint for the docs reviewer)
pnpm e2e                                      # Playwright on desktop, phone and tablet profiles (needs the local stack)
```

All scripts are listed in [CLAUDE.md](CLAUDE.md#commands).

### CI/CD

- **Every PR:** GitHub Actions run format, lint, typecheck, layer boundaries, unit tests (including the migration journal order), integration tests on the Supabase local stack with a check that migrations match the schema, build and E2E (also on the local stack: Auth, Postgres and Mailpit, with Playwright run from its image on the host network), check the docs (`pnpm docs:check`) and the translation catalogs (`pnpm i18n:check`), and check that the PR title is a Conventional Commit. Before opening a PR, a hook stops the first `gh pr create` and asks for two read-only agents: `docs-reviewer` compares the branch with the living docs ([ADR-0021](docs/adr/0021-documentation-review-by-a-reviewer-agent.md)), and `code-reviewer` looks for bugs and broken repository rules in its diff ([ADR-0042](docs/adr/0042-code-review-by-a-reviewer-agent.md)); each finding is fixed or answered in the PR's "Docs" or "Code review" section. The Vercel Git integration deploys a preview (`fra1`, behind Vercel Authentication) against the Supabase staging project; once it is ready, "Preview E2E" runs the Playwright suite against it, signing in as the staging test user (an admin of "E2E Org" on staging, see the Stage 1 demo setup), and reports a commit status on the PR; a commit that is on no branch of this repository (a fork's) is refused before any of its code runs ([ADR-0020](docs/adr/0020-stage-demos-partly-automated-on-previews.md)).
- **Dependabot:** weekly bumps of the SHA-pinned GitHub Actions (`ci:`) and npm security updates only, one PR per package (`build(deps):`; grouped security updates are off in the repository settings). The PR title check shortens a Dependabot title over the 72-character limit (`tools/dependabot-title/`) before linting it, since Dependabot's titles can't be configured.
- **Merge to `main`:** the deploy workflow migrates the staging database (`pnpm db:migrate` over TLS with the pinned Supabase CA), waits for approval in the GitHub `production` environment, migrates the production database, then builds and deploys production with the Vercel CLI and runs a smoke check ([ADR-0010](docs/adr/0010-deploy-pipeline-without-staging-deployment.md)). Vercel never deploys `main` on its own (`vercel.json`).
- **Monitoring:** errors go to Sentry EU without PII; a Sentry uptime monitor watches `/api/v1/health` in production, which also checks the database. The post-deploy smoke check requires `/api/v1/health` to answer 200 from `fra1` with the deployed commit.
- Secrets and variables: see below.

### Secrets and variables
Set by the product owner, never committed (values never appear here).

| Where | Name | Kind | Purpose |
|---|---|---|---|
| GitHub repo | `VERCEL_TOKEN` | secret | Vercel CLI in the deploy workflow |
| GitHub repo | `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | variables | Vercel CLI project link |
| GitHub repo | `PRODUCTION_HOST` | variable | Smoke-check target (`notqueue.vercel.app`) |
| GitHub repo | `VERCEL_AUTOMATION_BYPASS_SECRET` | secret | Vercel Protection Bypass for Automation, for "Preview E2E" (added in F-FOUND-PREVIEW-E2E; the Vercel project also needs "repository_dispatch Events" on) |
| GitHub repo | `SENTRY_AUTH_TOKEN` | secret | Source-map upload in `vercel build` (sensitive Vercel variables are not returned by `vercel pull`) |
| GitHub env `staging` | `MIGRATIONS_DATABASE_URL` | secret | Supabase staging, session pooler URL (IPv4) |
| GitHub env `production` | `MIGRATIONS_DATABASE_URL` | secret | Supabase production, session pooler URL (IPv4) |
| Vercel (all envs) | `NEXT_PUBLIC_SENTRY_DSN` | variable | Sentry ingest (EU) |
| Vercel (preview, production) | `SENTRY_AUTH_TOKEN` | secret | Source-map upload during build |
| Vercel (preview, production) | `CRON_SECRET` | secret | Used from F-EVENTS-OUTBOX; a different value per environment |
| Vercel (preview) | `DATABASE_URL` | secret | Supabase staging, transaction pooler URL (port 6543), user `notqueue_api.<project-ref>` from F-TENANT-CORE; added in F-FOUND-DB |
| Vercel (production) | `DATABASE_URL` | secret | Supabase production, transaction pooler URL (port 6543), user `notqueue_api.<project-ref>` from F-TENANT-CORE; added in F-FOUND-DB |
| Vercel (optional) | `DATABASE_POOL_MAX` | variable | Pool size per function instance, default 5 (F-FOUND-DB); not set |
| Vercel (preview) | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | variables | Supabase staging project URL and publishable key, used server-side only (F-AUTH-LOGIN, ADR-0029) |
| Vercel (production) | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | variables | Supabase production project URL and publishable key, used server-side only (F-AUTH-LOGIN) |
| Vercel (preview, production) | `SUPABASE_SECRET_KEY` | secret | The Supabase project's secret key (staging for Preview, production for Production): creates an invitee's account when they accept ([ADR-0038](docs/adr/0038-supabase-secret-key-in-the-request-path.md), F-AUTH-INVITES); a dedicated named secret key per project (e.g. `vercel_runtime`, Project Settings → API Keys), which must be `sb_secret_…` (the publishable key and the legacy `service_role` JWT are refused on first use), so it can be revoked without touching other keys; marked Sensitive in Vercel; never given to GitHub workflows |
| Vercel (preview) | `SMTP_URL`, `EMAIL_FROM` | secret, variable | Brevo's SMTP relay with an SMTP key, and the sender, for invitation emails ([ADR-0037](docs/adr/0037-app-sent-staff-emails-over-smtp.md), F-AUTH-INVITES). Not set on production until the product domain (ADR-0031): invitations there answer 503 |
| GitHub repo | `E2E_STAFF_EMAIL`, `E2E_STAFF_PASSWORD` | secrets | The staging test user "Preview E2E" signs in with (F-AUTH-LOGIN decision 8); created once in the staging project; its only access is the admin membership of "E2E Org", created by the F-AUTH-RBAC setup script in `docs/demos/stage-1.md`. Repository secrets, so the job doesn't get the `staging` environment's database URL |

Sentry org and project slugs live in `next.config.ts` (not secret). Add a row when a workflow or `.env.example` starts using a new name; `pnpm docs:check` fails until it's here. In the hosted Supabase projects, SSL enforcement is on and the Data API is off (F-FOUND-DB), and the `notqueue_api` role has a password set by the product owner (F-TENANT-CORE; never in migrations).

Supabase Auth in the hosted projects is set by hand to match `supabase/config.toml` (F-AUTH-LOGIN):
- sign-up off, email confirmations on, asymmetric (ECC P-256) JWT signing keys;
- passwords of at least 10 characters with letters and digits; email OTP expiry 900 s;
- site URL and redirect allow-list: production `https://notqueue.vercel.app/**`; staging the preview URLs `https://notqueue-*-not-queue.vercel.app/**` (the Vercel team slug is `not-queue`);
- custom SMTP through Brevo ([ADR-0031](docs/adr/0031-brevo-for-auth-emails.md)): on staging the sender address is rewritten to Brevo's shared domain (`brevosend.com`), which passes SPF, DKIM and DMARC; production gets it with the product domain, and until then sends no auth emails to staff (Supabase's default mailer reaches only the project team's own addresses);
- the "Magic link" and "Reset password" templates from `supabase/templates/` (one bilingual email each); Supabase allows editing them only with custom SMTP on, so production gets them together with SMTP.

## Documentation

- [docs/ROADMAP.md](docs/ROADMAP.md): delivery stages, definitions of done, open questions.
- [docs/FEATURES.md](docs/FEATURES.md): progress per stage, feature IDs and status, dependency graph, happy paths.
- `docs/features/<feature-id>/plan.md`: the approved plan of each feature, including its deviations.
- [docs/DESIGN.md](docs/DESIGN.md): surface principles, branding, design system, accessibility, the "you're called" moment, mockup process, approved mockups and token values.
- [docs/api/openapi.json](docs/api/openapi.json): the `/api/v1` contract (OpenAPI 3.1), generated from the routes and checked in CI; also served at `/api/v1/openapi.json`.
- [docs/adr/](docs/adr/README.md): architecture decision records: the rationale and rejected alternatives behind system-wide choices.
