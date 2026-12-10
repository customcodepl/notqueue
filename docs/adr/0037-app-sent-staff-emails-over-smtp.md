# ADR-0037: Staff emails sent by the app over SMTP

- **Status:** accepted
- **Date:** 2026-12-10
- **Related:** F-AUTH-INVITES (decisions 2 and 7), F-STAFF-MGMT, F-NOTIF-CORE, F-LEGAL-DOCS, F-RELEASE-READINESS, [ADR-0031](0031-brevo-for-auth-emails.md), [ADR-0036](0036-invitation-tokens-addressed-by-organization.md)

## Context
Invitation emails must stay valid for days (ADR-0036), come in the invitee's language and work the same for new and existing accounts. Supabase Auth's invite email lives only as long as the email OTP (15 minutes in our projects, 24 hours at most), has one template per project and refuses addresses that already have an account. ADR-0031 chose Brevo for Supabase Auth's emails and noted "no email code in the app". Volumes are small, and data must stay in the EU.

## Decision
The app sends staff emails itself through an `EmailSender` port with an SMTP adapter: Brevo's SMTP relay on the hosted environments, the local stack's Mailpit in development and tests. Texts come from next-intl, one email per locale. The invitation email is sent at the end of the action's transaction, so a failed send rolls the action back. Sign-in and reset emails stay with Supabase Auth (ADR-0031).

## Alternatives considered
- **Supabase Auth's invite email:** short-lived links, one bilingual template, no path for existing accounts.
- **Brevo's HTTP API:** a vendor-specific client; SMTP works with Mailpit locally and with any EU provider.
- **Wait for the outbox dispatcher (F-EVENTS-OUTBOX, Stage 4):** blocks Stage 1; the port lets sending move there later.

## Consequences
- **Positive:** the same provider and subprocessor as ADR-0031; full control of content and language; emails are testable locally.
- **Negative / accepted trade-offs:**
  - the app now has email code and SMTP credentials;
  - sending inside the transaction holds it open for the SMTP call, and a commit that fails after sending leaves a dead link (resend fixes it);
  - the Brevo free plan's 300 emails a day are shared with Supabase Auth's emails;
  - production sends nothing until the product domain exists (as ADR-0031).
- **Follow-ups:** `SMTP_URL` and `EMAIL_FROM` per environment; `src/infra/email/` is reachable only from `src/server/`; F-NOTIF-CORE decides whether customer email reuses the port; F-RELEASE-READINESS sets the product-domain sender.
