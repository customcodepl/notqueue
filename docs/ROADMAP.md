# Roadmap

Every stage ends with a version that is **deployed** (Vercel preview or production), **tested** (CI green) and **demoable** (there's a scripted walkthrough on real devices).

Stages describe the **code track**. The **product track** runs in parallel from the start: design decisions and mockups (Stage 2: F-DESIGN-DECISIONS, F-DESIGN-MOCKUPS) and legal documents (F-LEGAL-DOCS). See "Next up" in [FEATURES.md](FEATURES.md).

The baseline definition of done has two levels. A check applies once the tool it needs exists. For example, "in CI" applies from F-FOUND-PIPELINE on, and before that the same checks run locally and the summary says so.

**Every feature** (checked when the feature is closed):
- **Quality**
  - Lint, typecheck, unit, integration (real Postgres with RLS) and E2E tests pass in CI.
  - Docs are current: `pnpm docs:check` passes in CI, and the `docs-reviewer` agent's findings on the branch were fixed or answered before the PR was opened, as recorded in the PR's "Docs" section ([ADR-0021](adr/0021-documentation-review-by-a-reviewer-agent.md)).
  - Code reviewed: the `code-reviewer` agent's findings on the branch were fixed or answered before the PR was opened, as recorded in the PR's "Code review" section ([ADR-0042](adr/0042-code-review-by-a-reviewer-agent.md)).
  - Cross-tenant isolation tests cover all new endpoints (harness from F-TENANT-CORE, per-endpoint generation from F-AUTH-RBAC).
- **i18n**
  - All new UI strings exist in every enabled locale.
- **Design** (from Stage 2 onward)
  - UI matches [DESIGN.md](DESIGN.md) and the approved mockups (tokens, components, surface principles).
  - It meets the accessibility target in DESIGN.md: axe checks pass in Playwright.
  - It works with the longest supported language (and the pseudo-locale) without clipped or overlapping text.

**Every stage** (checked when the stage's last feature is closed):
- The demo script `docs/demos/stage-<n>.md` (steps, test data, expected results) has been run on the deployed preview: its _automated_ steps by a green "Preview E2E" status on the preview of the stage's last PR, the other steps by hand ([ADR-0020](adr/0020-stage-demos-partly-automated-on-previews.md)).
- **Design** (from Stage 2 onward)
  - Key flows get a manual screen-reader pass.
  - The UI has been checked on real phone and tablet sizes (at least iOS Safari and Android Chrome, plus one tablet in portrait and landscape).

---

## Version 1.0

### Stage 0: Foundations
**Goal:** a deployable, tested skeleton.
**Scope:**
- Repository setup: strict TypeScript, Tailwind, linting and formatting, layer-boundary checks.
- Conventional Commits enforced with commitlint and a husky `commit-msg` hook.
- Vitest and Playwright.
- GitHub Actions pipeline, including PR-title validation against Conventional Commits; Vercel project (`fra1`) with preview deployments.
- Supabase staging and production projects (`eu-central-1`), plus a local Supabase stack.
- Drizzle schema `app` with the first migration, including the outbox table and a helper that writes a domain event in the caller's transaction (the dispatcher comes in Stage 4).
- Hono API at `/api/v1` with `/health` and the OpenAPI spec.
- Documentation checks: in CI, links, paths, commands, ADR index and progress counts, layer READMEs and the secrets table; before each PR, a read-only reviewer agent compares the branch with the living docs ([ADR-0021](adr/0021-documentation-review-by-a-reviewer-agent.md)).
- next-intl with PL/EN, a missing-translation-key CI gate, and the `LocalizedText` type with its fallback resolver.
- Sentry (EU).
- The Playwright suite against every PR preview, with deterministic stage demo steps automated as specs ([ADR-0020](adr/0020-stage-demos-partly-automated-on-previews.md)).

**Product owner prerequisites** (before F-FOUND-PIPELINE): a GitHub repository; a Vercel team (Hobby to start, Pro before the first client and for Vercel Cron); Supabase staging and production projects in `eu-central-1` (Free to start, Pro before the first client); a Sentry organization on the EU host (it also runs the uptime check). The secrets and variables are listed in the [README](../README.md#secrets-and-variables).

**Done when:** the deployed app switches PL/EN, `/api/v1/health` and the OpenAPI spec respond, CI is green, and every PR gets a preview URL.

### Stage 1: Tenancy, auth & operator console
**Goal:** a secure multi-tenant foundation.
**Scope:**
- Organizations, venues (every settings column with its default; edited in Stages 3 and 5), profiles, memberships, invitations, platform admins.
- Supabase Auth (email + password and magic link, custom EU SMTP; on production with the product domain in Stage 7); JWT verification in the API.
- Tenant-scoped transactions, RLS policies and DB roles; the cross-tenant isolation test harness (two seeded tenants).
- Operator console: create an organization and venue, invite the first admin; suspend and reactivate organizations and venues; set retention days. Invitation acceptance.
- Audit log.

The operator and login screens here used unstyled default components until Stage 2, when F-DESIGN-SYSTEM restyled them with the design system.

**Done when:** the operator creates a tenant, its admin accepts the invite and logs in, and the admin sees only their own organization. An automated suite proves that a second tenant's data is inaccessible through every endpoint.

### Stage 2: Design foundations
**Goal:** deliberate, documented design decisions and approved mockups before any product UI is built.
**Scope:**
- **User contexts and principles per surface:** customer (phone, one-time, no install, outdoors, low attention), staff (tablet, busy, glanceable, large touch targets), venue admin and operator (desktop).
- **Branding:** the product brand vs per-venue branding (logo, accent color) on customer-facing screens, with contrast guardrails.
- **Design system:**
  - component foundation;
  - design tokens (color, typography, spacing, radius, motion) implemented as Tailwind theme variables;
  - icon set;
  - self-hosted fonts with full Polish diacritics.
- **Accessibility target:** WCAG 2.2 AA, plus AAA contrast (7:1) for key information on the customer status and called screens ([ADR-0026](adr/0026-accessibility-target-wcag-aa-plus-aaa-status-contrast.md)).
- **Light/dark mode** policy per surface.
- **The "you're called" moment:** handling of browser constraints (no Vibration API on iOS Safari, audio needs a prior user gesture, screen lock and backgrounded tabs) with the chosen mitigations, and the operational fallback for staff.
- **Layouts that tolerate text expansion**, plus a dev pseudo-locale.
- **Mockups** for review ([DESIGN.md §8](DESIGN.md#8-mockups--review-process)): low-fi flow sketches first, then hi-fi mockups in a design tool of join, status, called, staff dashboard (tablet, portrait and landscape), queue configuration, venue settings, QR poster, in the variants listed in DESIGN.md §8 (the full PL/EN, light/dark and venue-branding matrix for the customer screens).
- **Product brand** (name, logo, palette), in parallel with the low-fi sketches.
- Tokens and base components added to the codebase. Stage 1 screens are restyled with them.

**Done when:** the design principles, tokens and component choices are documented in [DESIGN.md](DESIGN.md) with every decision filled in, the mockups have been reviewed and **approved by the product owner** (recorded in the DESIGN.md decision log), and the token and component foundation is in the codebase with the baseline design checks wired into CI.

### Stage 3: Queue core & customer journey
**Goal:** a customer can join and track a queue.
**Scope:**
- Queues, service types (minimal), queue entries, ticket numbering per business day, entry event history.
- Domain state machine, routing (party size or service type → queue) and the baseline ETA, all with unit tests.
- Venue admin, first screens: the venue's enabled locales and default locale; queues and service types CRUD with per-language content.
- Mobile-first join page (QR-friendly URL) with a consent checkbox and a language switcher, following the approved mockups. A basic per-IP rate limit and idempotency keys on the join endpoint.
- Status page (polling for now) and a leave action. The entry token is stored locally, so reopening the join link restores the status page.

**Done when:** an admin enables PL and EN for a venue and creates a queue with a service type; then, on a phone, a user opens the venue's join link, joins as a party of 4, sees their ticket number, position and ETA, and leaves. E2E tests cover the flow, and the screens match the approved mockups.

### Stage 4: Staff dashboard & real-time
**Goal:** live queue operations.
**Scope:**
- Staff dashboard: active entries per queue; call, call next, recall, served, no-show, remove, return to queue; walk-in form; highlighting of overdue calls; undo for destructive actions; connection indicator.
- Optimistic concurrency.
- Outbox dispatcher (the table exists from Stage 0); Vercel Cron infrastructure (Vercel Pro here at the latest, if the Hobby cron limits are too tight for the sweep) and an outbox sweep for undelivered events; Supabase Realtime Broadcast (private venue channel for staff, public queue channel for customers); polling fallback.
- The `NotificationChannel` interface, with the status page as its first channel.
- The "you're called" experience as designed in Stage 2: enable-alerts step, sound, vibration where supported, wake lock, re-alerts, acknowledgement, a "come back by HH:MM" time, and the staff fallback signals ("alerts on", "last seen online") on the dashboard ([ADR-0027](adr/0027-called-moment-enable-alerts-and-staff-fallback.md)).
- ETA based on observed throughput.

**Done when:** a staff member calls a customer on a tablet and the customer's phone shows the called state within about a second. A two-browser E2E test covers this. A concurrency test proves that two staff can't call the same entry. The called flow has been verified on a real iPhone and a real Android phone.

### Stage 5: Venue admin
**Goal:** venues configure themselves without operator help.
**Scope:**
- Venue settings: timezone, business day start, contact-field policy, privacy notice URL, staff light/dark default, branding (logo and accent color, adjusted automatically when it fails the contrast check).
- Opening hours and exceptions. Joining is blocked while the venue is closed.
- Staff management: invite, role, venue scope, disable.
- Printable QR poster.

**Done when:** an admin configures and brands a restaurant from scratch and prints the QR poster, and a closed venue rejects joins with a localized message.

### Stage 6: Notification layer & i18n completeness
**Goal:** a pluggable notification layer, and the product fully usable in every launch language.
**Scope:**
- Notification policy, per-locale templates and a delivery log, on the `NotificationChannel` interface from Stage 4.
- A `fake_sms` channel that proves the plug-in path.
- Notification-specific retries (on top of the Stage 4 outbox sweep).
- A "near the front" event.
- Full PL/EN pass over all screens; a language change mid-wait is saved on the entry (the switcher itself exists from Stage 3); fallbacks for venue content.

**Done when:** a customer switches language mid-wait and the status page and the (fake) notifications follow it, the notification log shows deliveries per channel, and a full content pass confirms every screen and email is translated in every launch locale.

### Stage 7: Hardening, GDPR & pilot handover → **v1.0.0**
**Goal:** production-ready for the first client.
**Scope:**
- PII retention and anonymization job; tools for data export and erasure requests.
- Full abuse protection on the public endpoints (bot protection, active-entry caps), on top of the basic rate limit from Stage 3.
- Security headers and CSP; MFA for the operator account (question 22); a security review, including the Supabase secret key in the request path ([ADR-0038](adr/0038-supabase-secret-key-in-the-request-path.md)).
- An accessibility audit against the target in DESIGN.md.
- Load test of a busy evening: about 150 live status pages and 5 staff.
- Vercel and Supabase on their Pro plans (daily backups); point-in-time recovery enabled on production; production auth emails through Brevo on the product domain ([ADR-0031](adr/0031-brevo-for-auth-emails.md)), and the app's invitation emails over the same relay (`SMTP_URL`, `EMAIL_FROM` on Production, [ADR-0037](adr/0037-app-sent-staff-emails-over-smtp.md)); backup restore drill, alerting, and a runbook (deploy, rollback, migrations, incidents, rotating secrets, reviewing the operator account in the Supabase Auth logs, and what to check after a leak of the Supabase secret key, [ADR-0038](adr/0038-supabase-secret-key-in-the-request-path.md)).
- DPA, subprocessor list and privacy notice templates.
- Basic venue stats: served, average wait, no-show rate.

**Done when:** the restaurant is live on production; the load test, the restore drill and the accessibility audit pass; the legal documents are ready; and `v1.0.0` is tagged.

---

## After 1.0

| Item | Summary |
|---|---|
| **v1.1: SMS notifications** | SMSAPI.pl channel adapter, phone opt-in consent, delivery-report webhook, per-organization usage metering |
| Email & Web Push | Additional channel adapters; push requires a PWA install on iOS |
| Shared station accounts | Device-bound login for host-stand tablets |
| Venue display screen | A "Now calling" board for a TV at the venue |
| Native mobile apps | Consume `/api/v1`; Supabase Auth JWT as a Bearer token |
| Integrations | Per-tenant API keys, outgoing webhooks from the outbox, public API docs |
| Reservations | `resources` (tables, bays) and `bookings` that convert into queue entries |
| Payments & billing | Subscriptions and plans per organization; SMS usage billing |
| Analytics | Historical reports and exports per venue |
| Activity view | Venue admins browse their organization's audit log ([ADR-0034](adr/0034-append-only-audit-log-written-in-the-action-transaction.md)) |

---

## Open questions & pending decisions

Each question names the features whose plan must not be approved until it's answered (**Blocks**). Questions marked "none in v1" don't block anything.

### Product & technical
1. **Team size.** The plan assumes a solo developer (a single app with enforced module boundaries). A team may want stricter conventions or a monorepo. **Blocks:** none in v1 (solo assumed).
2. **Launch languages.** **Resolved 2026-10-11:** PL + EN in 1.0. More locales can be added later without architecture changes. The longest supported language for design checks is PL, plus the pseudo-locale.
3. **Queue model.** The plan assumes several queues per venue, with routing by party size or service type. Should a single queue with staff choosing whom to call be supported as well? **Blocks:** F-QUEUE-MODEL.
4. **Required contact fields.** With no SMS in v1, is phone required, optional or hidden by default? **Resolved 2026-11-12:** optional by default (no SMS in v1, data minimization); each venue can change it (F-VENUE-SETTINGS). The defaults for name and email are in the [F-TENANT-CORE plan](features/F-TENANT-CORE/plan.md).
5. **Staff login on shared devices.** Are individual accounts enough for 1.0, or is a host-stand tablet mode needed? **Resolved 2026-11-20:** individual accounts in v1; a tablet stays signed in for 30 days and staff switch by signing out and in (the email link makes it quick). A device mode with a PIN per person waits for the first client's feedback ([F-AUTH-LOGIN plan](features/F-AUTH-LOGIN/plan.md), decision 1).
6. **ETA method.** Is the throughput-based estimate with a configured fallback acceptable, or does the first client need per-service durations from day one? **Blocks:** F-QUEUE-MODEL (baseline ETA), F-QUEUE-ETA.
7. **Retention period.** Is 30 days the right default before PII is anonymized? It should be confirmed with the first client and legal counsel. **Blocks:** F-GDPR-DATA. **Resolved 2026-12-10 for the default:** 30 days, set per organization by the operator between 1 and 365 (`organizations.retention_days`); legal counsel confirms it with the first client, and changing the default later is one migration ([F-PLATFORM-CONSOLE plan](features/F-PLATFORM-CONSOLE/plan.md), decision 3).
8. **Bot protection.** Use Cloudflare Turnstile on the join form, or rely on rate limits only? **Blocks:** F-ABUSE-PROTECT, F-SEC-HARDENING (CSP).
9. **Backups.** **Resolved 2026-10-11:** daily backups of the Supabase Pro plan until go-live; point-in-time recovery is enabled in F-RELEASE-READINESS, before any real customer data. **Updated 2026-11-12:** Vercel and Supabase stay on their free plans until the first client, so there are no daily backups before then (there is no real data). Both move to Pro before the first client, in F-RELEASE-READINESS.
10. **Domains.** **Resolved 2026-10-11:** one shared domain with venue slugs in the path. Subdomains or custom domains per venue are a possible later (paid) extension.
11. **Pricing model.** Not needed for 1.0, but it affects usage metering (per venue, per entry, per SMS). **Blocks:** none in v1.
12. **SMS provider.** Confirm SMSAPI.pl before starting v1.1. **Blocks:** none in v1 (v1.1).
22. **Operator account protection.** Whoever holds the Supabase secret key, which the runtime holds since [ADR-0038](adr/0038-supabase-secret-key-in-the-request-path.md), can take over any account, the operator's included, and the operator can read across tenants. Is MFA required for the operator account, and do changes to it (password, email, sign-in links) raise an alert? Raised in the ADR-0038 security review (2026-12-10). **Resolved 2026-12-10:** yes to MFA: TOTP through Supabase Auth MFA, required for the operator account and checked by the API on every operator action. It comes in F-SEC-HARDENING (Stage 7), before go-live, so F-PLATFORM-CONSOLE ships without it; that plan records it as an ADR (it changes session handling, ADR-0029, and every platform route). No alerts in v1: the runbook includes a review of the operator account in the Supabase Auth logs.
23. **Preview E2E job isolation.** The "Preview E2E" job runs the deployed commit's code with the bypass secret and the staging test user, before steps that hold the Actions runtime token (the post steps of `checkout` and `setup-node`, `upload-artifact`), which that code could rewrite to poison `main`'s cache. Only code on a branch of this repository or a dependency the tests import can do it (F-FOUND-PREVIEW-E2E, deviation 7). Should the job run with no actions at all (`git fetch` of the public repository, Node from the Playwright image, no screenshot artifact), or is the narrowed risk acceptable? Raised in the review of `fix/f-found-preview-e2e` (2026-12-14). **Blocks:** F-SEC-HARDENING.
24. **Invitation resend cooldown.** An admin can resend one invitation as often as they like; each resend sends an email. The 50-open-invitation cap and the email provider's daily limit bound it today. Should resends of one invitation wait, e.g., a minute (a migration: the time of the last send)? Raised in the review of `fix/f-auth-invites` (2026-12-14, F-AUTH-INVITES deviation 13). **Blocks:** F-STAFF-MGMT.
25. **Field measurement of Core Web Vitals.** CI checks the budgets in a lab test ([ADR-0043](adr/0043-web-performance-budgets-checked-in-ci.md)), but real phones, networks and in-app browsers differ. Before go-live, should real users' LCP, INP and CLS be measured, and how: Vercel Speed Insights (another data flow at a provider we already use), the `web-vitals` library reporting to our own endpoint (no new provider, but we store and chart it), or not at all in v1? Any choice must send no PII and no entry tokens. Raised in the F-DESIGN-SYSTEM plan (2026-12-29, decision 12). **Blocks:** F-RELEASE-READINESS.

### Design
13. **Per-venue branding depth.** Product brand only, logo + accent color, or full theming? Should deeper branding be a paid tier later? **Resolved 2026-11-19 → [ADR-0023](adr/0023-venue-branding-logo-and-accent-color.md):** venue logo + one accent color, adjusted automatically when it fails the contrast check. Full theming as a paid tier stays a possible later extension.
14. **Design process.** Claude-generated HTML mockups, Figma with a designer, or a hybrid? Who signs off, and is a test with real venue staff and customers part of the approval? **Resolved 2026-11-19:** low-fi flow sketches, then hi-fi mockups in a design tool, with the product brand in parallel; the product owner approves the hi-fi after a short test with 2–3 venue staff and customers, or stand-ins when no venue is available ([DESIGN.md §8](DESIGN.md#8-mockups--review-process)).
15. **Product brand identity.** Is "notqueue" the final name? Who designs the logo and the product palette? **Resolved 2026-11-19:** "notqueue" is final (EU registers clear; the US mark NOQUEUE is the closest name, so a patent attorney confirms before the public launch). Claude proposed three directions and the product owner chose B, warm signal ([F-DESIGN-MOCKUPS plan](features/F-DESIGN-MOCKUPS/plan.md#product-brand-chosen-2026-11-19)).
16. **"You're called" fallback.** Should staff see whether a customer has alerts enabled or was recently online (connection metadata), so they know when to call out a name or phone the customer? **Resolved 2026-11-19 → [ADR-0027](adr/0027-called-moment-enable-alerts-and-staff-fallback.md):** yes, "alerts on" and "last seen online", connection state only.
17. **Staff dark mode default.** Should it be set per venue, per device or per user? **Resolved 2026-11-19:** a venue default (a venue setting in F-VENUE-SETTINGS), overridden per device ([DESIGN.md §5](DESIGN.md#5-light--dark-mode-per-surface)).
18. **Called-screen sound.** A custom sound or a system-like tone, and should venues be able to choose? **Blocks:** F-CALLED-EXPERIENCE.
19. **Accessibility beyond AA.** Is the AAA contrast target for customer status screens accepted, given that it may adjust venue brand colors? **Resolved 2026-11-19 → [ADR-0026](adr/0026-accessibility-target-wcag-aa-plus-aaa-status-contrast.md):** accepted for key information on the customer status and called screens.

### Legal
20. **Legal basis for walk-ins.** When staff add a walk-in, the customer ticks no consent box. Is the legal basis the performance of the service (Art. 6(1)(b) GDPR) with the information duty met by the venue's poster and a verbal notice, and what may the optional staff note contain? Raised in F-DESIGN-MOCKUPS (low-fi sketches, 2026-11-19). **Blocks:** F-LEGAL-DOCS, F-STAFF-ACTIONS.
21. **Audit log retention.** Audit entries hold staff user IDs, personal data of the venue's employees. How long are they kept? Suggested: 12 months, to be confirmed with legal counsel. Raised in F-AUDIT-LOG (2026-12-10, [ADR-0034](adr/0034-append-only-audit-log-written-in-the-action-transaction.md)). **Blocks:** F-GDPR-DATA.
