# ADR-0032: Authorization model: memberships, a permission map in code, checks in the application layer

- **Status:** accepted
- **Date:** 2026-12-09
- **Related:** F-AUTH-RBAC (decisions 1–4 and 6), F-AUTH-INVITES, F-PLATFORM-CONSOLE, F-STAFF-MGMT, F-REALTIME, [ADR-0004](0004-business-logic-in-own-api.md), [ADR-0005](0005-tenant-isolation-rls.md), [ADR-0022](0022-database-roles-and-tenant-scoped-transactions.md), [ADR-0029](0029-api-managed-sessions-and-local-jwt-verification.md), [ADR-0030](0030-user-scoped-transactions.md), [ADR-0033](0033-tenant-addressed-api-paths.md)

## Context
Staff and venue admins belong to organizations, and staff work in some venues of their organization. The README keeps roles in our own `memberships` table with a permission map in code, independent of the auth vendor. Server Components may call `application/` directly, so checks in the HTTP layer alone would leave pages unprotected. A disabled member must lose access at once, although access tokens live for an hour (ADR-0029). RLS already isolates tenants (ADR-0005), but public and system flows (join, outbox, cron) run as `app_tenant` without a signed-in user.

## Decision
- Each user has at most one membership per organization, with a role (`admin` or `staff`), a venue scope (`all` or selected venues; an admin always has `all`) and a status.
- Permissions are named capabilities in `core`, mapped from roles in one table in code and never stored in the database.
- Authorization runs in the application layer, inside the tenant transaction: `TenantUnitOfWork.runAs(userId, orgId, fn)` reads the active membership first and gives use cases an actor, and they check it with `authorize`. The API only maps the errors to problems.
- RLS stays the tenant boundary. The venue scope is enforced by `authorize` and proven by the per-endpoint isolation suite, not by policies.
- `app_user` may read its own memberships, and the organizations and venues they cover, read-only. This widens [ADR-0030](0030-user-scoped-transactions.md) from "rows the user owns" to "rows the user's memberships cover".

## Alternatives considered
- **A third role, venue manager:** no client has asked for it; adding an enum value later is cheap.
- **Permissions in a database table per organization:** configurable roles that v1 doesn't need, and much harder to test.
- **A Hono middleware that checks the membership in its own transaction:** doesn't protect Server Components and costs a second transaction per request.
- **Venue scope in RLS, applied only when a user is set:** a second, more complex policy on every venue-scoped table, for access within one tenant, which isn't a cross-tenant leak.
- **Listing a user's organizations through `app_platform`, or one tenant transaction per membership:** cross-tenant access for every signed-in request, or N+1 queries.

## Consequences
- **Positive:**
  - pages and the API make the same decisions;
  - the check and the work see one snapshot;
  - a disabled membership takes effect on the next request;
  - the permission map is one tested table.
- **Negative / accepted trade-offs:**
  - one membership query per tenant request;
  - a staff member's venue scope depends on application code and tests, not on the database;
  - `app_user` policies have subqueries over memberships.
- **Follow-ups:**
  - tenant use cases with a signed-in user go through `runAs`;
  - new permissions are added to the map in `src/core/authz/`;
  - F-AUTH-INVITES and F-PLATFORM-CONSOLE grant the writes on memberships they need;
  - F-REALTIME authorizes private channels with a `security definer` function over `app.memberships`.
