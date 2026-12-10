# ADR-0039: Platform admins in a table, checked in the platform transaction, behind a `platform` access class

- **Status:** accepted
- **Date:** 2026-12-10
- **Related:** F-PLATFORM-CONSOLE (decisions 1 and 2), F-GDPR-DATA, F-SEC-HARDENING, ROADMAP question 22, [ADR-0022](0022-database-roles-and-tenant-scoped-transactions.md), [ADR-0032](0032-authorization-model.md), [ADR-0033](0033-tenant-addressed-api-paths.md) (extended), [ADR-0035](0035-every-platform-transaction-is-audited.md)

## Context
The operator console reads and writes across tenants through `app_platform` (ADR-0022), so who counts as an operator is the most sensitive check in the system. Platform admins aren't members of an organization, so the membership model of ADR-0032 doesn't cover them. ADR-0035 left the check of the `operator` actor as a follow-up. v1 has one operator, the product owner, and no MFA until F-SEC-HARDENING (question 22). ADR-0033 defines three access classes (`public`, `user`, `tenant`) and 404 for callers who must not learn that a resource exists.

## Decision
- Operators are rows in `app.platform_admins` (`user_id`). No API role can write the table; the product owner adds or removes a row in SQL.
- `PlatformUnitOfWork.run` checks, inside its own transaction and before `fn` runs, that an `operator` actor has a row, and otherwise throws `NotAPlatformAdminError`. `system` actors skip the check.
- Operator endpoints live under `/api/v1/platform/…` with a fourth access class, `platform`. A signed-in caller who isn't a platform admin gets 404 `not_found`, an anonymous one 401. The isolation suite checks both for every `platform` route.

## Alternatives considered
- **A claim in the Supabase JWT (`app_metadata.role`):** setting it needs the secret key, and a removed operator keeps access until the token expires (up to an hour).
- **An `operator` membership role:** platform admins aren't members of any organization (rejected in F-AUTH-RBAC).
- **Operator routes under `/orgs/{orgId}` with a bypass of the membership check:** mixes tenant and platform access on one path and makes the bypass easy to misuse.
- **403 for non-operators:** reveals that the console exists.

## Consequences
- **Positive:**
  - no operator use case can skip the check, since it sits in the only way into `app_platform` for user actors;
  - removing the row takes effect on the next request;
  - one place for F-SEC-HARDENING to require MFA.
- **Negative / accepted trade-offs:** one extra query per platform transaction; adding an operator needs SQL access to the production database.
- **Follow-ups:**
  - every operator route declares `x-access: platform` and lives under `/platform`;
  - `/me` reports `isOperator` from the user's own row (`app_user` reads only its own);
  - F-SEC-HARDENING adds MFA to the same check.
