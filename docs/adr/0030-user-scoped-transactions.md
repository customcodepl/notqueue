# ADR-0030: User-scoped transactions with an `app_user` role

- **Status:** accepted
- **Date:** 2026-11-20
- **Related:** F-AUTH-LOGIN, F-AUTH-RBAC, F-AUTH-INVITES, [ADR-0005](0005-tenant-isolation-rls.md), [ADR-0022](0022-database-roles-and-tenant-scoped-transactions.md), [ADR-0032](0032-authorization-model.md)

## Context
[ADR-0022](0022-database-roles-and-tenant-scoped-transactions.md) gives the runtime two transaction roles: `app_tenant`, scoped by `app.org_id`, and `app_platform`, across tenants. Some rows belong to a person rather than to a tenant: a staff profile exists before any membership, and one person can work for several organizations. Reading such rows through `app_platform` would give operator-level access to every signed-in request. Reading them through `app_tenant` needs an organization the user may not have yet.

## Decision
We add a third transaction role, `app_user`. `withUserTransaction(userId, fn)` switches to it with `set local role` and sets `app.user_id` with `set_config(..., true)`. RLS on user-owned tables allows only rows where the owner is `app.current_user_id()`. Use cases reach it only through a `UserUnitOfWork` port, as with the other two. The runtime role `notqueue_api` keeps no privileges of its own. This extends ADR-0022 without changing it.

## Alternatives considered
- **Read profiles through `app_platform`:** no new role, but every signed-in request would run with cross-tenant access.
- **Put profiles under a tenant:** a person working for two organizations would have two profiles, and a new user has no organization yet.
- **Let the `authenticated` Supabase role read them:** that is Supabase's own access path, which the API doesn't use (ADR-0029).

## Consequences
- **Positive:** user-owned rows are isolated by RLS the same way tenant rows are; a missing context sees nothing.
- **Negative / accepted trade-offs:** one more role, with its own grants, policies and tests; the isolation harness gets a second registry for user-scoped tables.
- **Follow-ups:**
  - F-AUTH-RBAC also sets `app.user_id` in tenant transactions, so tenant policies can use the user;
  - every user-scoped table goes into the user registry of the isolation harness;
  - the boundary rules restrict `withUserTransaction` like the other helpers.
