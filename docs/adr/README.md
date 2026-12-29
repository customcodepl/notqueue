# Architecture decision records

Decisions that affect more than one feature or the whole system and are costly to reverse. Feature-local decisions live in each plan's "Decisions" section. Start a new ADR from [TEMPLATE.md](TEMPLATE.md).

| ADR | Title | Status | Date |
|---|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | accepted | 2026-10-13 |
| [0002](0002-hosting-and-database.md) | Hosting and database: Vercel + Supabase | accepted | 2026-10-11 |
| [0003](0003-eu-regions-of-us-providers.md) | EU regions of US-owned providers, with a portability exit | accepted | 2026-10-11 |
| [0004](0004-business-logic-in-own-api.md) | Business logic in our own API layer | accepted | 2026-10-11 |
| [0005](0005-tenant-isolation-rls.md) | Tenant isolation: shared schema, RLS and tenant-scoped transactions | accepted | 2026-10-11 |
| [0006](0006-transactional-outbox.md) | Transactional outbox for domain events | accepted | 2026-10-11 |
| [0007](0007-realtime-changed-signal.md) | Supabase Realtime Broadcast as a "changed" signal | accepted | 2026-10-11 |
| [0008](0008-hashed-entry-tokens.md) | Unguessable entry tokens, stored hashed | accepted | 2026-10-11 |
| [0009](0009-gated-deploy-and-migration-pipeline.md) | Gated deploy and migration pipeline | superseded by 0010 | 2026-10-22 |
| [0010](0010-deploy-pipeline-without-staging-deployment.md) | Deploy pipeline without a staging deployment | accepted | 2026-10-22 |
| [0011](0011-database-access-and-pooling.md) | Database access: Drizzle and postgres.js over the Supavisor transaction pooler | superseded by 0013 | 2026-11-04 |
| [0012](0012-integration-tests-on-supabase-local-stack.md) | Integration tests on the Supabase local stack | accepted | 2026-11-04 |
| [0013](0013-database-access-with-node-postgres.md) | Database access: Drizzle and node-postgres over the Supavisor transaction pooler | accepted | 2026-11-04 |
| [0014](0014-api-conventions.md) | API conventions: problem+json with stable codes, no-store, `serverTime` field | accepted | 2026-11-09 |
| [0015](0015-composition-root.md) | Composition root in `src/server/` | accepted | 2026-11-09 |
| [0016](0016-documentation-checks-per-pull-request.md) | Documentation checks per pull request | superseded by 0017 | 2026-11-11 |
| [0017](0017-documentation-review-before-opening-a-pull-request.md) | Documentation review before opening a pull request | superseded by 0021 | 2026-11-11 |
| [0018](0018-locale-resolved-per-request-without-locale-in-url.md) | Locale resolved per request, without the locale in the URL | accepted | 2026-11-11 |
| [0019](0019-locales-and-localized-text-in-core.md) | Supported locales and `LocalizedText` in `core` | accepted | 2026-11-11 |
| [0020](0020-stage-demos-partly-automated-on-previews.md) | Stage demos partly automated on PR previews | accepted | 2026-11-11 |
| [0021](0021-documentation-review-by-a-reviewer-agent.md) | Documentation review by a reviewer agent | accepted | 2026-11-12 |
| [0022](0022-database-roles-and-tenant-scoped-transactions.md) | Database roles and tenant-scoped transactions | accepted | 2026-11-12 |
| [0023](0023-venue-branding-logo-and-accent-color.md) | Venue branding: logo and one accent color, contrast adjusted automatically | accepted | 2026-11-19 |
| [0024](0024-ui-foundation-shadcn-and-two-layer-tokens.md) | UI foundation: shadcn/ui on Radix with two-layer Tailwind tokens | accepted | 2026-11-19 |
| [0025](0025-self-hosted-fonts-and-ui-assets.md) | Self-hosted fonts and UI assets | accepted | 2026-11-19 |
| [0026](0026-accessibility-target-wcag-aa-plus-aaa-status-contrast.md) | Accessibility target: WCAG 2.2 AA, plus AAA contrast on customer status screens | accepted | 2026-11-19 |
| [0027](0027-called-moment-enable-alerts-and-staff-fallback.md) | The called moment: an enable-alerts step plus staff fallback signals | accepted | 2026-11-19 |
| [0028](0028-mockups-in-artifacts-with-the-repo-as-source-of-truth.md) | Mockups in claude.ai artifacts, with the repo as the source of truth | accepted | 2026-11-19 |
| [0029](0029-api-managed-sessions-and-local-jwt-verification.md) | API-managed sessions in HttpOnly cookies, verified locally against JWKS | accepted | 2026-11-20 |
| [0030](0030-user-scoped-transactions.md) | User-scoped transactions with an `app_user` role | accepted | 2026-11-20 |
| [0031](0031-brevo-for-auth-emails.md) | Brevo as the SMTP provider for auth emails | accepted | 2026-11-20 |
| [0032](0032-authorization-model.md) | Authorization model: memberships, a permission map in code, checks in the application layer | accepted | 2026-12-09 |
| [0033](0033-tenant-addressed-api-paths.md) | Tenant-addressed API paths, with 404 for non-members | accepted | 2026-12-09 |
| [0034](0034-append-only-audit-log-written-in-the-action-transaction.md) | Append-only audit log, written in the action's transaction | accepted | 2026-12-10 |
| [0035](0035-every-platform-transaction-is-audited.md) | Every platform transaction is attributed and audited | accepted | 2026-12-10 |
| [0036](0036-invitation-tokens-addressed-by-organization.md) | Invitation links with a hashed token, addressed by organization | accepted | 2026-12-10 |
| [0037](0037-app-sent-staff-emails-over-smtp.md) | Staff emails sent by the app over SMTP | accepted | 2026-12-10 |
| [0038](0038-supabase-secret-key-in-the-request-path.md) | Supabase secret key in the request path, behind an auth admin port | accepted | 2026-12-10 |
| [0039](0039-platform-admins-and-platform-access-class.md) | Platform admins in a table, checked in the platform transaction, behind a `platform` access class | accepted | 2026-12-10 |
| [0040](0040-what-suspension-blocks.md) | What a suspended organization or venue blocks | superseded by 0041 | 2026-12-10 |
| [0041](0041-suspension-answers-403-everywhere.md) | What a suspended organization or venue blocks, with one 403 answer | accepted | 2026-12-11 |
| [0042](0042-code-review-by-a-reviewer-agent.md) | Code review by a reviewer agent before opening a pull request | accepted | 2026-12-11 |
| [0043](0043-web-performance-budgets-checked-in-ci.md) | Web performance budgets, checked in a lab test in CI | accepted | 2026-12-29 |
