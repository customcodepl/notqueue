# ADR-0033: Tenant-addressed API paths, with 404 for non-members

- **Status:** accepted
- **Date:** 2026-12-09
- **Related:** F-AUTH-RBAC (decisions 5 and 7), every later staff and admin endpoint, [ADR-0014](0014-api-conventions.md), [ADR-0032](0032-authorization-model.md), extended by [ADR-0039](0039-platform-admins-and-platform-access-class.md)

## Context
A user can belong to several organizations, so every tenant request has to say which one it is for. The same API serves the browser (cookies) and future native apps (Bearer tokens). Every endpoint must be covered by the cross-tenant isolation suite (ADR-0005), which is easiest when a request for another tenant can be built mechanically. The answer for a foreign tenant must not confirm that it exists.

## Decision
- Tenant endpoints carry the organization, and where needed the venue, in the path: `/api/v1/orgs/{orgId}/…` and `/api/v1/orgs/{orgId}/venues/{venueId}/…`.
- A caller who isn't an active member of the organization, or whose venue scope doesn't include the venue, gets 404 `not_found`. A member without the permission gets 403 `forbidden`.
- Every route declares its access class (`public`, `user` or `tenant`) as the OpenAPI extension `x-access`. The per-endpoint isolation suite reads the classes from the route registry and fails on a route without one.

## Alternatives considered
- **An "active organization" header or cookie:** shorter paths, but hidden state per request, harder to cache and to test.
- **Venue-only paths (`/venues/{venueId}`):** the organization would have to be looked up across tenants on every request.
- **403 for non-members:** tells a caller that another tenant's ID exists.
- **A list of routes kept in the test:** nothing ties it to the routes, so a new endpoint is easy to forget.

## Consequences
- **Positive:**
  - stateless requests, the same for cookies and Bearer;
  - the isolation suite generates foreign-tenant requests by swapping IDs;
  - no existence oracle for other tenants.
- **Negative / accepted trade-offs:**
  - longer paths;
  - UUIDs in staff and admin URLs (no PII).
- **Follow-ups:**
  - every new route declares `x-access`;
  - every `tenant` route gets a request recipe in the suite's manifest;
  - public customer endpoints use the venue slug instead (F-PUBLIC-VENUE).
