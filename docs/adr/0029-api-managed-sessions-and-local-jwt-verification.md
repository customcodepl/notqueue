# ADR-0029: API-managed sessions in HttpOnly cookies, verified locally against JWKS

- **Status:** accepted
- **Date:** 2026-11-20
- **Related:** F-AUTH-LOGIN, F-AUTH-RBAC, F-AUTH-INVITES, F-SEC-HARDENING, [ADR-0004](0004-business-logic-in-own-api.md), [ADR-0015](0015-composition-root.md), [ADR-0038](0038-supabase-secret-key-in-the-request-path.md)

## Context
Staff, admins and the operator sign in with Supabase Auth (README). [ADR-0004](0004-business-logic-in-own-api.md) says clients never query Supabase directly and all client mutations go through `/api/v1`. The standard Supabase pattern runs supabase-js in the browser and keeps tokens where scripts can read them. Every API request needs a verified identity, and future native apps should reuse the same API with the same tokens. Requests go through serverless functions, so a network round trip per request to verify a token adds latency to every call.

## Decision
The browser never talks to Supabase. The API signs users in server-side through an `AuthProvider` port, and keeps the access and refresh tokens in host-only `HttpOnly`, `Secure`, `SameSite=Lax` cookies. It refreshes an expired access token transparently in its authentication middleware. Clients other than the browser send the same Supabase access token as `Authorization: Bearer`. Access tokens are verified locally against the project's JWKS (asymmetric keys, cached), with issuer, audience and expiry checks, and no call to Supabase per request. Unsafe cookie-authenticated requests must carry a matching `Origin`.

## Alternatives considered
- **`@supabase/ssr` with supabase-js in the browser:** the documented pattern, but browser code calls Supabase, against ADR-0004, and tokens are readable by scripts.
- **Verify with `getUser()` on every request:** revocation takes effect at once, but every request makes a network round trip to Supabase.
- **Our own sessions table, opaque session IDs:** full control, but we would rebuild what Supabase Auth already gives us and lose Bearer tokens that native apps can reuse.

## Consequences
- **Positive:**
  - no auth SDK or Supabase URL in the browser bundle;
  - XSS can't read tokens;
  - one identity for API routes and Server Components;
  - native apps can use Bearer tokens later.
- **Negative / accepted trade-offs:**
  - a revoked session stays valid until its access token expires (1 hour). This is acceptable because authorization (F-AUTH-RBAC) checks memberships in the database on every request;
  - the hosted projects must use asymmetric JWT signing keys;
  - we own the cookie, refresh and Origin-check code.
- **Follow-ups:**
  - `@supabase/*` may be imported only in `src/infra/auth/` (dependency-cruiser rule);
  - F-SEC-HARDENING reviews the Origin check and the cookie flags;
  - a native client needs a refresh endpoint for Bearer tokens when it arrives.
