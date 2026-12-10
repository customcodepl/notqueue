# ADR-0036: Invitation links with a hashed token, addressed by organization

- **Status:** accepted
- **Date:** 2026-12-10
- **Related:** F-AUTH-INVITES (decisions 1, 4 and 8), F-PLATFORM-CONSOLE, F-STAFF-MGMT, F-PUBLIC-VENUE, [ADR-0008](0008-hashed-entry-tokens.md), [ADR-0022](0022-database-roles-and-tenant-scoped-transactions.md), [ADR-0033](0033-tenant-addressed-api-paths.md), [ADR-0037](0037-app-sent-staff-emails-over-smtp.md), [ADR-0038](0038-supabase-secret-key-in-the-request-path.md)

## Context
An invitation grants a role in an organization to whoever holds its link, so the link is a credential. The invitee has no session yet, so the API must find the invitation before it knows the tenant, but every tenant query runs in a transaction scoped to one organization (ADR-0022), and cross-tenant queries belong to the platform module only. Links travel by email and can end up in browser history, server logs and `Referer` headers. A link that expires in minutes is unusable for staff who read email the next day.

## Decision
An invitation gets a random 32-byte token, sent once and stored only as a SHA-256 hash (as ADR-0008). The link carries the organization ID next to the token in its fragment, `/invite#o=<orgId>&t=<token>`, and the page posts both in the request body, so the lookup runs in that organization's tenant transaction. Invitations are single-use and expire 7 days after they are sent; resending rotates the token. An account that already exists accepts only while signed in as the invited address.

## Alternatives considered
- **The token alone, resolved by a `security definer` function (`token_hash → org_id`):** a second cross-tenant entry point outside the platform module, to review and test.
- **Token in the path or query string:** lands in Vercel logs, browser history and `Referer`.
- **Accepting with any signed-in account:** a forwarded email would grant access to someone else.
- **72-hour expiry:** safer, but awkward over a weekend.

## Consequences
- **Positive:** no new cross-tenant lookup; a database leak exposes no usable link; the token stays out of server logs.
- **Negative / accepted trade-offs:** the organization ID is visible in the link (not PII, and it reveals nothing without a member's session); the page needs JavaScript to read the fragment.
- **Follow-ups:** tokens are never logged or sent to Sentry; the isolation suite proves that another organization's ID with a valid token gives 404.
