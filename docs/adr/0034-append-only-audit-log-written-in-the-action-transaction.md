# ADR-0034: Append-only audit log, written in the action's transaction

- **Status:** accepted
- **Date:** 2026-12-10
- **Related:** F-AUDIT-LOG (decisions 1, 3 and 4), F-AUTH-INVITES, F-PLATFORM-CONSOLE, F-STAFF-MGMT, F-GDPR-DATA, [ADR-0005](0005-tenant-isolation-rls.md), [ADR-0006](0006-transactional-outbox.md), [ADR-0022](0022-database-roles-and-tenant-scoped-transactions.md), [ADR-0032](0032-authorization-model.md), [ADR-0035](0035-every-platform-transaction-is-audited.md)

## Context
Admin actions (invitations, role and scope changes, data-subject erasure) and operator actions must leave a record of who did what, for venues as data controllers and for the platform as processor. The record must exist exactly when the action committed, must not be editable by the API or by an admin covering their tracks, and must not become a new store of customer PII. Use cases don't see SQL (ADR-0022), and authorization runs inside the tenant transaction (ADR-0032).

## Decision
We keep an append-only table `app.audit_events`. Use cases write to it through an `audit` port on their transaction context, in the same transaction as the action; the unit of work binds the actor (the `runAs` member, or the platform actor), so a use case can't name another one. An entry holds the actor, a dotted action name, a target, a payload of IDs, enums, numbers and booleans, and the database time; no IP address, user agent or customer PII. No API role has `update` or `delete` on the table, and a trigger refuses update, delete and truncate for every role, the owner included.

## Alternatives considered
- **Reuse the outbox:** its rows are dispatched and may be pruned, and its consumers (realtime, notifications) aren't the audience.
- **Triggers on the audited tables:** catch row changes but not intent, and copy PII from the rows.
- **Application logs or Sentry:** not durable, not queryable per tenant, and a PII risk.
- **Grants only, no trigger:** the owner and any future role with `bypassrls` could still edit history.

## Consequences
- **Positive:** an entry commits or rolls back with its action; tenants can't read, forge or change each other's entries (RLS, isolation harness); the actor can't be spoofed by a use case.
- **Negative / accepted trade-offs:**
  - correcting entries (e.g. an erasure ordered by a court) needs a migration that disables the trigger;
  - no reader in v1: the operator uses the Supabase SQL editor; an admin-facing view is "After 1.0" in ROADMAP;
  - entries hold staff user IDs, personal data of the venue's employees, so they need a retention period (ROADMAP question 21).
- **Follow-ups:**
  - every admin and operator action records an entry (F-AUTH-INVITES, F-PLATFORM-CONSOLE, F-STAFF-MGMT, F-GDPR-DATA);
  - F-GDPR-DATA deletes entries past the retention period once question 21 is answered.
