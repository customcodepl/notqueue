# ADR-0038: Supabase secret key in the request path, behind an auth admin port

- **Status:** accepted
- **Date:** 2026-12-10
- **Related:** F-AUTH-INVITES (decision 3), F-AUTH-LOGIN, F-PLATFORM-CONSOLE, F-GDPR-DATA, F-SEC-HARDENING, [ADR-0029](0029-api-managed-sessions-and-local-jwt-verification.md), [ADR-0036](0036-invitation-tokens-addressed-by-organization.md)

## Context
Public sign-up is off in both Supabase projects, so an invitee can't create their own account, and only Supabase Auth's admin API, called with the secret key, can create a confirmed user. Holding the invitation token proves the address (ADR-0036), so the email confirmation step adds nothing. F-AUTH-LOGIN kept the secret key out of the request path: only the seed and the E2E setup used it. The key bypasses all access rules on the auth schema.

## Decision
The API holds `SUPABASE_SECRET_KEY` server-side and uses it only through an `AuthAdmin` port: to look an account up by email and to create a confirmed account with a password when an invitation is accepted. The adapter lives in `src/infra/auth/` and is reachable only from the composition root. Each Vercel environment gets its own project's key: Preview the staging key, Production the production key.

## Alternatives considered
- **Public sign-up on, invitees sign up with the publishable key:** anyone could create accounts in our projects, and we would rely on unconfirmed-email handling.
- **Supabase's invite email creates the user:** short-lived links and no path for existing accounts (ADR-0037).
- **A separate privileged service for account creation:** more infrastructure than a solo v1 needs.

## Consequences
- **Positive:** sign-up stays closed; invitees get a confirmed account in one step.
- **Negative / accepted trade-offs:** a leak of the runtime environment exposes the key; Preview deployments, built from any branch, hold the staging key, as they already hold the staging `DATABASE_URL`.
- **Follow-ups:** the key is never logged or sent to Sentry; the "Preview E2E" job still doesn't get it (F-AUTH-LOGIN); F-PLATFORM-CONSOLE and F-GDPR-DATA (account erasure) use the same port; F-SEC-HARDENING reviews its use.
