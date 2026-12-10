# ADR-0035: Every platform transaction is attributed and audited

- **Status:** accepted
- **Date:** 2026-12-10
- **Related:** F-AUDIT-LOG (decision 2), F-PLATFORM-CONSOLE, F-GDPR-DATA, [ADR-0005](0005-tenant-isolation-rls.md), [ADR-0022](0022-database-roles-and-tenant-scoped-transactions.md), [ADR-0034](0034-append-only-audit-log-written-in-the-action-transaction.md), [ADR-0039](0039-platform-admins-and-platform-access-class.md)

## Context
ADR-0005 and ADR-0022 promise that operator access through `app_platform`, which sees every tenant, is audited. As a convention that holds only while every operator use case remembers to record an entry, and reads of tenant data would usually go unrecorded. Operator traffic is small: one operator, a handful of requests a day. Scheduled jobs (retention, the outbox sweep) may also need cross-tenant access.

## Decision
`PlatformUnitOfWork.run(actor, fn)` takes an actor, an operator (user ID) or a system job (name), and gives `fn` an audit log bound to it. When `fn` records no entry, the unit of work throws and the transaction rolls back. Operator reads of tenant data record an entry too.

## Alternatives considered
- **Audit operator mutations only, by convention:** cheaper, but reads of tenant data go unrecorded and a forgotten entry goes unnoticed.
- **An automatic entry per platform transaction, written by the unit of work:** always present, but says nothing about what was done.

## Consequences
- **Positive:** the "audited operator role" is enforced by code; every cross-tenant transaction names who ran it.
- **Negative / accepted trade-offs:** the check guards against forgetting, not against a meaningless entry; operator list views write an entry per request.
- **Follow-ups:**
  - F-PLATFORM-CONSOLE checks that the operator actor is a platform admin;
  - jobs that use `app_platform` run with a `system` actor.
