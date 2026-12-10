# ADR-0031: Brevo as the SMTP provider for auth emails

- **Status:** accepted
- **Date:** 2026-11-20
- **Related:** F-AUTH-LOGIN, F-AUTH-INVITES, F-LEGAL-DOCS, F-RELEASE-READINESS, [ADR-0003](0003-eu-regions-of-us-providers.md), [ADR-0037](0037-app-sent-staff-emails-over-smtp.md)

## Context
Sign-in links, password resets and later invitations are sent by Supabase Auth. Its built-in mailer is rate-limited and not meant for production, so a custom SMTP provider is needed. The emails hold personal data (the address, a sign-in link), so the provider is a subprocessor and should keep data in the EU. Volumes in v1 are small (tens a day), and the product owner wants a free plan until the first client.

## Decision
We use Brevo (France) as the custom SMTP provider of Supabase Auth in both hosted projects, on its free plan (300 emails a day) until the first client. The SMTP credentials are set in the Supabase dashboard, not in our code. The sender is a verified address with SPF and DKIM: on staging the provider's shared domain until the product domain exists, and on production only the product domain.

## Alternatives considered
- **Mailjet (France, owned by Sinch):** also EU and free, but 200 emails a day and Mailjet branding on the free plan.
- **Amazon SES in `eu-central-1`:** cheap at scale, but US-owned (ADR-0003 accepts that risk only where there's no good EU option).
- **Supabase's built-in mailer:** rate-limited, not for production.

## Consequences
- **Positive:** EU-owned processing for auth emails at no cost in v1; no email code in the app.
- **Negative / accepted trade-offs:** the free plan may add Brevo branding to emails (checked when the account is created); the daily cap is shared with any marketing email; production sending waits for the product domain.
- **Follow-ups:**
  - F-LEGAL-DOCS adds Brevo to the subprocessor list;
  - F-RELEASE-READINESS moves to a paid plan and the product domain before the first client;
  - F-NOTIF-CORE decides separately whether customer emails use the same provider.
