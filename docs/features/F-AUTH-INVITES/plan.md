# F-AUTH-INVITES: Invitations

- **Stage:** 1 (Tenancy, auth & operator console)
- **Status:** done (2026-12-10); plan approved 2026-12-10
- **Depends on:** F-AUTH-RBAC (done)
- **Unblocks:** F-PLATFORM-CONSOLE (invite the first admin), F-STAFF-MGMT (invite staff screen)
- **ADRs:** [ADR-0008](../../adr/0008-hashed-entry-tokens.md), [ADR-0014](../../adr/0014-api-conventions.md), [ADR-0015](../../adr/0015-composition-root.md), [ADR-0022](../../adr/0022-database-roles-and-tenant-scoped-transactions.md), [ADR-0029](../../adr/0029-api-managed-sessions-and-local-jwt-verification.md), [ADR-0031](../../adr/0031-brevo-for-auth-emails.md), [ADR-0032](../../adr/0032-authorization-model.md), [ADR-0033](../../adr/0033-tenant-addressed-api-paths.md), [ADR-0034](../../adr/0034-append-only-audit-log-written-in-the-action-transaction.md); new: [ADR-0036](../../adr/0036-invitation-tokens-addressed-by-organization.md) (decisions 1, 4, 8), [ADR-0037](../../adr/0037-app-sent-staff-emails-over-smtp.md) (decisions 2, 7), [ADR-0038](../../adr/0038-supabase-secret-key-in-the-request-path.md) (decision 3)

## Goal
An admin invites an email address to their organization with a role and a venue scope. The invitee gets an email in the chosen language, opens the link within 7 days, sets a password (or signs in, if they already have an account) and lands in `/app` as an active member with that role and scope. Admins see pending invitations, resend and revoke them. Every step is in the audit log, and no token or email address reaches logs, the audit log or the outbox.

## Scope
- **Core (`src/core/invitations/`):**
  - `Invitation` with a state machine: `pending` → `accepted` | `revoked`. "Expired" is derived from `expiresAt` and the current time, not stored.
  - The rules: an admin invitation always has venue scope `all`; `selected` needs at least one venue; only a `pending`, unexpired invitation can be accepted, resent or revoked.
  - Email normalization (`trim`, lower case) and a basic syntax check.
  - The invitation token: 32 random bytes, base64url, stored as a SHA-256 hash (as ADR-0008). Core gets the random bytes as a parameter, so it stays pure.
- **Database:** tables `app.invitations` and `app.invitation_venues`; `app_tenant` may insert memberships and their venues (the ADR-0032 follow-up). See "Data model and API changes".
- **Auth admin port (decision 3):** `AuthAdmin` in `application/ports/` with `findUserIdByEmail(email)` and `createConfirmedUser(email, password)`. The adapter in `src/infra/auth/admin.ts` uses `SUPABASE_SECRET_KEY`, which the request path now holds, server-side only.
- **Email (decision 2):** an `EmailSender` port and an SMTP adapter (`nodemailer`) in `src/infra/email/`. Locally it sends to the stack's Mailpit (SMTP 54325); hosted, it uses Brevo's SMTP relay. The invitation email has an HTML and a text part, one per locale, with all strings from next-intl (`invitationEmail.*`).
- **Use cases (`src/application/invitations/`):**
  - `createInvitation`, `listInvitations`, `resendInvitation`, `revokeInvitation`: through `runAs`, permission `staff.manage`.
  - `previewInvitation` and `acceptInvitation`: public, addressed by organization ID and token (decision 1).
  - `createInvitation` also takes a platform path for F-PLATFORM-CONSOLE: its core (validation, token, row, email) is a function both an admin and an operator use case can call. The operator use case itself comes in F-PLATFORM-CONSOLE.
- **Tenant unit of work:** a new `runAsInvitee(userId, orgId, fn)`. It runs without a membership check and gives the context an audit log that records the invitee as a `member` actor (decision 5).
- **API:** four tenant routes and two public routes (see below), new problem codes, `docs/api/openapi.json`.
- **Screens** (unstyled default components, as for the other Stage 1 screens; PL and EN):
  - `/invite`: accepting an invitation.
  - `/app/orgs/[orgId]/invitations`: a minimal admin page to invite, list, resend and revoke (decision 6), linked from `/app` for members with `staff.manage`.
- **Config and secrets:** `SUPABASE_SECRET_KEY`, `SMTP_URL` and `EMAIL_FROM` in `.env.example` and the README secrets table. `supabase/config.toml` exposes Mailpit's SMTP port. Product-owner steps for Vercel Preview: the staging secret key and the Brevo SMTP key.
- **Seed:** `pnpm db:seed` prints nothing new; the E2E setup reuses the demo admin.

What later features need from this one:
- **F-PLATFORM-CONSOLE:** the invitation core, callable from a platform transaction with an operator actor; the acceptance flow as is.
- **F-STAFF-MGMT:** the four tenant endpoints and the `staff.invitation.*` audit actions; it replaces the minimal admin page.
- **F-GDPR-DATA:** invitations hold staff email addresses; it deletes closed invitations (decision 9).

## Out of scope
| Item | Feature that delivers it |
|---|---|
| Operator inviting the first admin of a new organization, operator console | F-PLATFORM-CONSOLE |
| Staff list, changing role and scope, disabling a member, the designed invite screen | F-STAFF-MGMT |
| Styled screens and emails in the design system | F-DESIGN-SYSTEM (Stage 1 screens); emails with the product domain in F-RELEASE-READINESS |
| Sending the email through the outbox with retries | F-EVENTS-OUTBOX can move it later; here it is sent in the request (decision 7) |
| Deleting closed invitations | F-GDPR-DATA (decision 9) |
| Per-IP rate limits on the public endpoints | F-QUEUE-JOIN (basic limit), F-ABUSE-PROTECT |
| Invitation emails on production | F-RELEASE-READINESS (product domain, as ADR-0031) |

## Affected modules
- **core:** `invitations/` (model, state machine, token hash, email normalization); no new permission (`staff.manage` exists).
- **application:** ports `auth-admin.ts`, `email-sender.ts`, invitation repositories on `TenantTransactionContext`, `runAsInvitee` on `TenantUnitOfWork`; use cases in `invitations/`.
- **infra:** `db/schema/invitations.ts`, migration `0005`, `db/invitations.ts` (repository), membership writes in `db/memberships.ts`, `runAsInvitee` in `db/unit-of-work.ts`; `auth/admin.ts` (port adapter, env); `email/` (SMTP adapter, env, invitation email rendering); registries in `db/testing/`.
- **api:** `routes/invitations.ts`, `problems.ts`, `docs/api/openapi.json`.
- **server:** wiring of `AuthAdmin` and `EmailSender` in `api.ts` and `use-cases.ts`.
- **app:** `/invite`, `/app/orgs/[orgId]/invitations`, a link on `/app`.
- **i18n:** `invite.*`, `invitations.*`, `invitationEmail.*`, `errors.*` in `pl.json` and `en.json`.
- **Repo config:** `.env.example`, README (secrets table, hosted Auth and email setup), `supabase/config.toml`, dependency-cruiser (`src/infra/email/` only from `src/server/`, as `src/infra/auth/`).

## Data model and API changes
**Migration `0005_invitations.sql`** (generated, plus hand-written grants as in `0003`):
- Enum `app.invitation_status`: `pending`, `accepted`, `revoked`.
- Table `app.invitations`:
  - `id uuid primary key default gen_random_uuid()`;
  - `org_id uuid not null references app.organizations(id)`;
  - `email text not null`, check `email = lower(btrim(email))` and length at most 320;
  - `role app.member_role not null`, `venue_scope app.venue_scope not null default 'all'`, check admin → `all`;
  - `locale text not null` (language of the email; checked in code, as F-TENANT-CORE decision 5);
  - `token_hash bytea not null unique`;
  - `status app.invitation_status not null default 'pending'`;
  - `expires_at timestamptz not null default now() + interval '7 days'` (decision 4);
  - `invited_by uuid null references auth.users(id) on delete set null`;
  - `accepted_by uuid null references auth.users(id) on delete set null`, `membership_id uuid null`;
  - `accepted_at`, `revoked_at timestamptz null`; `created_at`, `updated_at timestamptz not null default now()` with the `updated_at` trigger;
  - unique `(org_id, id)` for the composite FK below; partial unique index on `(org_id, email) where status = 'pending'` (one pending invitation per address and organization).
- Table `app.invitation_venues (org_id, invitation_id, venue_id)`, primary key `(invitation_id, venue_id)`, composite FKs to `invitations (org_id, id)` (cascade) and `venues (org_id, id)`, as `membership_venues`.
- RLS enabled and forced on both. `app_tenant`: `select`, `insert`, `update` on `invitations` and `select`, `insert` on `invitation_venues`, where `org_id = app.current_org_id()`. No `delete`; no policies for `app_user` or `app_platform` (F-PLATFORM-CONSOLE adds its own).
- `app.memberships` and `app.membership_venues`: new `insert` policies and grants for `app_tenant`, `org_id = app.current_org_id()`.
- Both new tables go into `TENANT_TABLES`.

**Endpoints.** Tenant routes are `/orgs/{orgId}/...` with access class `tenant` and permission `staff.manage` (ADR-0033). Caller not a member, or without the permission: 404 `not_found` / 403 as the existing routes.

| Method and path | Access | Request | Response | Errors |
|---|---|---|---|---|
| `POST /orgs/{orgId}/invitations` | tenant | `{ email, role, venueScope, venueIds?, locale }` | 201 `Invitation` | 400 `validation_failed`, 409 `already_member`, 409 `invitation_pending`, 409 `invitation_limit_reached`, 503 `email_unavailable` |
| `GET /orgs/{orgId}/invitations` | tenant | – | 200 `{ invitations: Invitation[], serverTime }`, pending only, expired ones flagged | – |
| `POST /orgs/{orgId}/invitations/{invitationId}/resend` | tenant | – | 200 `Invitation` (new token, new expiry) | 404 `invitation_not_found`, 410 `invitation_closed`, 503 `email_unavailable` |
| `DELETE /orgs/{orgId}/invitations/{invitationId}` | tenant | – | 204 | 404 `invitation_not_found`, 410 `invitation_closed` |
| `POST /invitations/preview` | public | `{ orgId, token }` | 200 `{ organizationName, role, venueNames, email, accountExists, expiresAt, serverTime }` | 404 `invitation_not_found`, 410 `invitation_expired`, 410 `invitation_closed` |
| `POST /invitations/accept` | public (cookie optional) | `{ orgId, token, password? }` | 200 `{ orgId }` and session cookies when an account was created | the preview errors, plus 401 `unauthenticated` (account exists, not signed in), 403 `invitation_email_mismatch`, 409 `account_exists`, 409 `already_member`, 422 `weak_password` |

`Invitation` = `{ invitationId, email, role, venueScope, venueIds, expiresAt, expired, createdAt }`. The token travels only in the request body and the link's fragment, never in a path or query string.

**Acceptance** (`acceptInvitation`):
1. Find the invitation by `orgId` and the token's hash in a tenant transaction; check it is pending and unexpired.
2. Signed in: the identity's email must equal the invitation's. Not signed in: if an account exists, answer 401 and the page shows the sign-in form (the existing `/auth/sign-in`). Otherwise create a confirmed account with the given password through `AuthAdmin`: holding the token proves the address.
3. In one `runAsInvitee` transaction: lock the invitation (`for update`), insert the membership and its venues, mark the invitation accepted, record `staff.invitation.accepted`, and write `invitation.accepted` and `membership.created` to the outbox.
4. A new account is signed in with its password (the existing sign-in use case, which creates the profile), and the API sets the session cookies.

## Conventions
- **Tenant isolation:** both tables have `org_id`, RLS and registry entries. The public routes are tenant-addressed by `orgId` in the body, so no lookup crosses tenants (decision 1). The four tenant routes get `TENANT_REQUESTS` recipes; the public routes are declared `public` in the isolation suite, plus a case that B's `orgId` with A's token gives 404.
- **Authorization:** tenant use cases check `staff.manage` on `ctx.actor`; venue IDs must belong to the organization (composite FK, plus a 400 before it).
- **Audit:** `staff.invitation.created`, `staff.invitation.resent`, `staff.invitation.revoked` by the admin; `staff.invitation.accepted` by the invitee. Target `invitation` with its ID; payload `role`, `venueScope`, `venueCount`, and `membershipId` on acceptance. No email address.
- **State changes:** through the core state machine; outbox events `invitation.created`, `invitation.resent`, `invitation.revoked`, `invitation.accepted`, `membership.created`, with IDs and enums only.
- **GDPR:** the email address is in the table, the email and the admin responses (`no-store`), never in logs, Sentry, the audit log, the outbox or a URL. Tokens are stored hashed and never logged. Closed invitations are deleted by F-GDPR-DATA (decision 9).
- **Time:** `expires_at` is set by the database (`now()`); "expired" compares with the transaction's `now()`. The email says "valid for 7 days" instead of a date, so it needs no timezone. Responses carry `serverTime`.
- **i18n:** every screen and email string in PL and EN; the email's language is the invitation's `locale` (defaults to the admin's locale in the form).
- **API:** Zod schemas, `defineRoute`, problem+json codes in the registry, `pnpm api:spec`.
- **Layers:** `@supabase/*` and `nodemailer` only in `src/infra/`, reachable only from `src/server/`.

## UI screens
Unstyled default components, as ROADMAP Stage 1 says; restyled in F-DESIGN-SYSTEM. No mockup exists for these screens (DESIGN.md §8 lists none for Stage 1).
- **`/invite#o=<orgId>&t=<token>`:** reads the fragment, calls preview, and shows one of:
  - the organization, role and email, with "Set a password" (new account) and "Join";
  - "Sign in to accept" with a password form (account exists), then "Join";
  - "You are signed in as another address", with "Sign out";
  - "The invitation has expired / was revoked / was already used", with what to do next.
  After joining it redirects to `/app`.
- **`/app/orgs/[orgId]/invitations`:** a form (email, role, venue scope with venue checkboxes, email language) and the list of pending invitations with "Resend" and "Revoke". Checked at phone and tablet sizes and in the longest locale.

## Test plan
- **Unit:** state machine and rules; token generation and hashing; email normalization; use cases with fake ports and a fake clock (expiry at the boundary, resend after expiry, revoke after acceptance, accept with a mismatched email, account-exists race); route handlers and problem mapping; email rendering in both locales with no missing key.
- **Integration (local stack):** migration, RLS and grants on both tables and the membership inserts; the isolation suite (four tenant recipes, the cross-organization token case); `runAsInvitee` audit entry; the `AuthAdmin` adapter against local Auth (find, create, duplicate); the SMTP adapter delivering to Mailpit; two concurrent acceptances of one invitation create one membership.
- **E2E (`@local`, Mailpit):** admin invites a new address → the email arrives → the invitee sets a password → `/app` shows the organization with the staff role; an existing user accepts by signing in; a revoked link shows the message. axe on `/invite` and the admin page.
- **E2E (`@preview`):** `/invite` with an unknown token shows the "not found" state (deterministic, no email needed).
- **Manual (Stage 1 demo):** the full flow on the preview with a real inbox through Brevo.

## Implementation steps
1. `feat(invites): add invitation model`: core model, state machine, token, email normalization, unit tests.
2. `feat(db): add invitations tables`: schema, migration `0005`, membership insert policies and grants, repository, registries, integration tests.
3. `feat(auth): add auth admin port`: `AuthAdmin` port, adapter on the secret key, env, integration tests on the local stack.
4. `feat(email): add smtp email sender`: `EmailSender` port, SMTP adapter, Mailpit locally, invitation email in PL and EN, tests.
5. `feat(invites): add invitation use cases`: create, list, resend, revoke, preview, accept; `runAsInvitee`; audit and outbox; unit and integration tests.
6. `feat(api): add invitation endpoints`: routes, problem codes, OpenAPI, isolation recipes.
7. `feat(invites): add invitation acceptance page`: `/invite` with its states, i18n.
8. `feat(invites): add admin invitations page`: `/app/orgs/[orgId]/invitations` and the link from `/app`.
9. `test(e2e): cover the invitation flow`: `@local` flow through Mailpit, `@preview` unknown-token spec.
10. `docs(invites): document invitations`: README (secrets, hosted setup), Stage 1 demo steps, ADRs, FEATURES.

## Done when
- From ROADMAP Stage 1 "Done when": "its admin accepts the invite and logs in, and the admin sees only their own organization" works for an admin-created invitation; the operator path follows in F-PLATFORM-CONSOLE.
- Demo: on the preview, an admin invites a real address, the email arrives through Brevo, the invitee sets a password, signs in, and sees only that organization with the invited role and scope; a revoked link no longer works.
- Baseline definition of done: lint, typecheck, unit, integration and E2E in CI; `pnpm docs:check` green and the docs-reviewer findings handled; isolation suite covers the six new endpoints; all strings in PL and EN. Design checks: axe on both screens; the screens stay unstyled until F-DESIGN-SYSTEM, as for the rest of Stage 1.

## Risks and open questions
- **The runtime holds the Supabase secret key** (decision 3). It gives the whole Auth admin API, not only account creation: whoever holds it can reset any password, generate a sign-in link for any account (the operator's included) and delete users, and RLS and `requirePermission` don't stop a real user's session. The `AuthAdmin` port narrows our code, not the key. Mitigations:
  - only `src/infra/auth/admin.ts` uses it at runtime, reachable only from `src/server/`; the helpers that reset passwords and delete users are in `admin-fixtures.ts`, which only the seed and tests may import (dependency-cruiser);
  - never logged; errors carry only the status and the provider's error code (unit test);
  - a dedicated named key per project, marked Sensitive in Vercel (README); Preview gets the staging key only, which holds test data, as the staging `DATABASE_URL` already does, so staging passwords are never reused on production;
  - F-SEC-HARDENING reviews it, the F-RELEASE-READINESS runbook covers rotation and a leak, and operator MFA comes in F-SEC-HARDENING (ROADMAP question 22, resolved 2026-12-10).
- **An account without a membership** if acceptance step 3 fails after step 2 created the account (e.g. a concurrent acceptance wins). Only the token holder can cause it, and the account is the invited address's own; they sign in to accept another invitation. Not cleaned up in v1.
- **Production has no app email until the product domain** (ADR-0031). Production has no tenants before F-PLATFORM-CONSOLE, so nothing is blocked; without `SMTP_URL` the invite endpoints answer 503 `email_unavailable` rather than falling back to Mailpit.
- **Brevo free plan: 300 emails a day**, shared with Supabase Auth emails on staging. Mitigation: at most 50 pending invitations per organization (409 `invitation_limit_reached`).
- **Looking up an account by email:** Supabase's admin API has no exact "get by email"; the adapter uses the users list with a `filter` and matches exactly. Fine at v1 volumes; revisit if it gets slow.
- **No blocking ROADMAP questions.** Decision 9 adds a retention rule for invitations to F-GDPR-DATA's scope next to open question 21.

## Decisions to confirm
All approved by the product owner on 2026-12-10 as recommended. Decisions 1, 4 and 8 are recorded in [ADR-0036](../../adr/0036-invitation-tokens-addressed-by-organization.md), 2 and 7 in [ADR-0037](../../adr/0037-app-sent-staff-emails-over-smtp.md), 3 in [ADR-0038](../../adr/0038-supabase-secret-key-in-the-request-path.md).

1. **Invitation link and token (ADR):** recommended a random 32-byte token stored as a SHA-256 hash (as ADR-0008), single-use, with the organization ID next to it in the link's fragment: `/invite#o=<orgId>&t=<token>`. The page posts both in the body. The org ID makes the lookup tenant-addressed (ADR-0033), so no security-definer function crosses tenants; the fragment keeps the token out of server logs, `Referer` and analytics. Alternative: an opaque token alone with a `security definer` resolver (`token_hash → org_id`), which F-PUBLIC-VENUE needs for slugs anyway; one more cross-tenant entry point to review.
2. **Invitation emails sent by the app (ADR):** recommended our own `EmailSender` port with an SMTP adapter: Brevo's SMTP relay hosted (already a subprocessor under ADR-0031), Mailpit locally. We get a 7-day link, one email per locale and one path for new and existing accounts. Alternative: Supabase Auth's `/invite` email. It needs no email code, but the link lives only as long as the OTP expiry (15 minutes now, 24 hours at most), there is one bilingual template per project, and it refuses addresses that already have an account. This changes ADR-0031's "no email code in the app", so the new ADR relates to it; F-NOTIF-CORE can reuse the port for customer email.
3. **Supabase secret key in the request path (ADR):** recommended yes, behind the `AuthAdmin` port, to create a confirmed account at acceptance (public sign-up stays off) and to look accounts up by email. This changes the F-AUTH-LOGIN premise that the request path never holds it (that deviation was about the Preview E2E job, not Vercel). Alternative: turn public sign-up on and let invitees sign up with the publishable key, then match the invitation; anyone could then create accounts in our project, and we would rely on unconfirmed-email handling.
4. **Expiry:** recommended 7 days, resend rotates the token and restarts the 7 days; the old link stops working. Alternative: 72 hours, safer but awkward over a weekend.
5. **Acceptance transaction:** recommended a new `TenantUnitOfWork.runAsInvitee(userId, orgId, fn)` that skips the membership check (the user isn't a member yet) and audits as a `member` actor with the invitee's ID. Alternative: `run` (no actor) plus a separate audit write, which would break ADR-0034's "entry in the same transaction by the acting user".
6. **Admin screen in this feature:** recommended a minimal unstyled page (invite, list, resend, revoke), so the Stage 1 demo and the operator workaround C-8 work without curl; F-STAFF-MGMT replaces it. Alternative: API only, and the demo uses `curl` with a session cookie.
7. **Sending in the request:** recommended sending the email inside the transaction, as its last step: if sending fails, everything rolls back and the admin gets 503 `email_unavailable` and can retry. A commit failure after sending leaves a dead link, which "Resend" fixes. Alternative: commit first and send after, which can leave a pending invitation nobody received; or wait for the outbox dispatcher (F-EVENTS-OUTBOX, Stage 4).
8. **Existing accounts and other organizations:** recommended that one person can accept invitations to several organizations (memberships are per organization, ADR-0032), and that an existing account accepts only while signed in as the invited address. Alternative: allow accepting with any signed-in account, which would let a forwarded email grant access to someone else.
9. **Retention of invitation emails:** recommended that F-GDPR-DATA deletes invitations 30 days after they are accepted, revoked or expired (the audit log keeps the IDs). Recorded in F-GDPR-DATA's description in FEATURES.md. Alternative: keep them with the membership until the member is erased.

## Deviations
Recorded during implementation; none changes an ADR.

1. **A weak password answers 400 `validation_failed`** with the rule in `errors[0].code` (`too_short`, `too_long`, `needs_letter_and_digit` or `weak_password`), not 422 `weak_password`: the same shape `POST /me/password` already uses, so clients handle one convention.
2. **The invitation repository came in step 5**, with the use cases that need it, not in step 2 with the tables; step 2 shipped the schema, migration `0005_invitations`, policies and grants.
3. **Email helpers moved to `src/core/auth/email.ts`** (`normalizeEmail`, `isEmail`, `MAX_EMAIL_LENGTH`), shared by sign-in, email links and invitations instead of a copy in `core/invitations`.
4. **Re-inviting an address whose pending invitation has expired** revokes the expired one in the same transaction (audited as `staff.invitation.revoked` with `replaced: true`) and creates a new one, since the partial unique index allows one pending invitation per address.
5. **No axe checks yet:** the repository has no axe setup; it arrives with F-DESIGN-SYSTEM ("axe in CI"), which restyles and checks every Stage 1 screen, these two included. The screens use labelled fields, `role="alert"`/`role="status"` messages and headings, covered by the E2E role locators.
6. **The operator path is not built here:** the create core takes a tenant transaction; F-PLATFORM-CONSOLE shares it from a platform transaction when it adds "invite the first admin".
7. **Test seeding:** `seedTwoTenants` now creates a pending invitation per tenant, and `deleteSeededTenants` removes seeded tenants in foreign-key order; the integration tests that seed committed tenants use it.
8. **E2E needs the local secret key:** `playwright.config.ts` passes `SUPABASE_SECRET_KEY` (the local stack's well-known key) to the web server. The email flows are `@local` (Mailpit); on previews the link-error states and inviting a current member run (the latter added after the merge, deviation 12), and the Brevo flow is the manual demo (Stage 1 demo steps 22–27).
9. **Preview E2E and demo need migration `0005` on staging** and the Preview variables `SUPABASE_SECRET_KEY`, `SMTP_URL` and `EMAIL_FROM`, set by the product owner after merge.
10. **Email rendering and wiring sit elsewhere than "Affected modules" says:** the invitation email is rendered in `src/i18n/emails/invitation-email.ts` (next-intl messages, no infra needed), and an `InvitationMailer` port (`application/ports/invitation-mailer.ts`) sits between the use cases and `EmailSender`, so use cases hand over data, not HTML. The composition root wires `AuthAdmin` in `src/server/auth.ts` and the mailer in `src/server/email.ts`, which `api.ts` and `use-cases.ts` import.
11. **Commit `aba11e1` also carries documentation and tooling changes made in parallel outside this plan:** the `admin-fixtures.ts` split with its dependency-cruiser rule, the local-only secret-key fallback in `env.ts`, ROADMAP question 22 (operator account protection, blocks F-PLATFORM-CONSOLE), and wording in FEATURES, README and this plan's risks.
12. **After the merge, a check of the secret key's form and a preview check of the key:** the Stage 1 demo found the publishable key in Vercel's `SUPABASE_SECRET_KEY`, which made every invitation answer `auth_unavailable` (Supabase answered 401 `no_authorization`). `readAuthAdminConfig` now accepts only `sb_secret_…` (a publishable key gets its own message; legacy `service_role` JWTs, quotes and whitespace are refused too), and the untagged E2E test "inviting a current member says so" checks the key on every preview through the `already_member` answer, without sending an email. The test plan above is kept as approved.
13. **Fixes after a code review (2026-12-14, `fix/f-auth-invites`):**
   - **Concurrent invitations.** The pending-address check and the 50-invitation cap ran without a lock, so two concurrent invitations of one address got a 500 (the unique index) instead of 409, and concurrent invitations could pass the cap. Creating an invitation now takes a transaction-level advisory lock per organization first (`InvitationRepository.lockOpenInvitations`, `pg_advisory_xact_lock`; no table privilege needed), and the repository maps a unique violation on `create` to `InvitationPendingError`. The operator's path shares the core and gets both. Integration tests run two real concurrent transactions: one address (one created, the other `InvitationPendingError`, 409; the unique-violation mapping alone makes it pass) and the cap (one created at 49 open, the other refused; this one fails without the lock).
   - **Resending an expired invitation reopens it**, so it now checks the cap under the same lock (409 `invitation_limit_reached`). Renewing an open one doesn't change the count.
   - **Permission before the account lookup.** `createInvitation` looked the address up in Supabase Auth before `runAs` checked `staff.manage`, so any member could make the API call the admin API. It now checks the permission in a short transaction first, then looks the address up, then creates in a transaction that checks again. The operator's path is checked by the API's operator middleware before the use case runs.
   - **Accessible names.** Each row's "Resend" and "Revoke" buttons had the same name in every row; their `aria-label` now names the address ("Resend invitation to {email}"), starting with the visible text (WCAG 2.5.3). The operator console's invitation list (F-PLATFORM-CONSOLE) had the same buttons and got the same labels.
   - **The plan differed from the code, which stays:**
     - Outbox event types are `staff.invitation.created|resent|revoked|accepted` and `staff.membership.created` (the audit actions' names), not `invitation.*` and `membership.created` as "Conventions" says. Nothing consumes them yet; F-EVENTS-OUTBOX starts from these names.
     - An expired invitation can still be resent or revoked (only acceptance needs it unexpired, `core/invitations/invitation.ts`), unlike the rule in "Scope"; that is what lets an admin renew or clean up an expired invitation.
     - The account lookup sends the address in the query string of the Supabase Auth admin API (`GET /users?filter=…`). That is an exception to "no PII in URLs", kept on purpose: a server-to-processor call over TLS, the only lookup by address the admin API offers, and not logged by the app.
   - **Not done:** a cooldown between resends of one invitation needs a migration (the time of the last send); the 50-invitation cap and the email provider's daily limit bound it for now. ROADMAP question 24 asks it for F-STAFF-MGMT.
