# api

The versioned HTTP API at `/api/v1` (Hono): routing, Zod contracts, OpenAPI, problem+json errors. Translates HTTP into `application` use cases and holds no business logic.

- **May import:** `application`, `core`, `i18n`.
- **Must not import:** `infra` or `src/server/`. Dependencies arrive through `createApi(deps)`, wired in the composition root ([ADR-0015](../../docs/adr/0015-composition-root.md)).

## Layout
- `app.ts`: `createApi(deps)`, middleware order, error handling; `problems.ts`: the problem code registry; `context.ts`: `ApiEnv`.
- `middleware/`: request ID, `Cache-Control: no-store`, `authenticate` (identity from a Bearer token or the session cookies, refreshing an expired cookie session), `requireAuth` and `identityOf` for protected routes, and `originCheck` for unsafe cookie requests ([ADR-0029](../../docs/adr/0029-api-managed-sessions-and-local-jwt-verification.md)); `requireOperator`, which answers 404 to anyone who isn't a platform admin on `/platform/…`, before validation ([ADR-0039](../../docs/adr/0039-platform-admins-and-platform-access-class.md)).
- `session-cookies.ts`: the HttpOnly session cookies (`__Host-` prefix on HTTPS); the only place that reads or writes them. `src/server/session.ts` reuses their names for Server Components.
- `request-origin.ts`: the origin the browser asked for, from the `Host` header (`next dev` and `next start` put `localhost` in the request URL); used by `originCheck` and for email link callbacks.
- `access.ts`: `defineRoute(access, config)`, `createRoute` with the route's access class (`public`, `user`, `tenant` or `platform`) as `x-access` ([ADR-0033](../../docs/adr/0033-tenant-addressed-api-paths.md), [ADR-0039](../../docs/adr/0039-platform-admins-and-platform-access-class.md)), and `routeAccesses(app)` for the isolation suite.
- `routes/`: one file per route group: `defineRoute` declaration and handler factory. `auth.ts` (sign-in, sign-out, refresh), `email-links.ts` (sign-in and reset links, callback) and `me.ts` (`/me`, `/me/password`) from F-AUTH-LOGIN; `memberships.ts` (`/me/memberships`) and `organizations.ts` (`/orgs/{orgId}`, `/orgs/{orgId}/venues/{venueId}`) from F-AUTH-RBAC; `invitations.ts` (`/orgs/{orgId}/invitations…` for admins, `/invitations/preview` and `/invitations/accept` for the token holder) from F-AUTH-INVITES; `platform.ts` (`/platform/organizations…`: list, create a tenant, details, `PATCH` for status and retention days, venues, admin invitations) from F-PLATFORM-CONSOLE.
- `schemas/`: shared Zod schemas (`Problem` and `problemResponse`, time formats, `Locale` and `LocalizedText`, the `orgId`, `venueId` and `invitationId` path parameters).
- `spec.ts`: `pnpm api:spec`; `testing.ts`: `fakeApiDeps` for tests.

## Conventions ([ADR-0014](../../docs/adr/0014-api-conventions.md))
- Errors are `application/problem+json`: throw `ApiProblem(code)` with a code from the registry in `problems.ts`. A new code also needs a message under `errors.<code>` in every catalog in `src/i18n/messages/` (a test checks it). Schema failures, unknown routes, authorization errors (`NotAMemberError`, `NotFoundError` and `NotAPlatformAdminError` → 404 `not_found`, `ForbiddenError` → 403 `forbidden`, `OrganizationSuspendedError` → 403 `organization_suspended`, [ADR-0041](../../docs/adr/0041-suspension-answers-403-everywhere.md)) and unexpected errors are turned into problems by `app.ts`; every 5xx is reported through `ErrorReporter`.
- `detail` and `errors` reach the client: never put PII in them.
- Every response is `Cache-Control: no-store` and carries `x-request-id`.
- Time formats come from `schemas/time.ts`; responses that drive countdowns use `withServerTime`.

## Adding a route
1. In `routes/<name>.ts`, declare it with `defineRoute(access, …)` (its access class, Zod request and response schemas, the `Problem` schema for error responses) and export a handler factory that takes only the use cases it needs: `(deps) => RouteHandler<typeof route, ApiEnv>`.
2. Add those use cases to `ApiDeps` and register the route in `createApi` with `app.openapi(route, handler(deps))`.
3. Wire the real use cases in `src/server/api.ts` and fakes in `testing.ts`.
4. Test it with `createApi(fakeApiDeps(...)).request(...)`.
   A `tenant` route also gets a request recipe in `TENANT_REQUESTS` in `src/server/isolation.int.test.ts`, the per-endpoint isolation suite, and a `platform` route one in `PLATFORM_REQUESTS`. Operator routes live under `/platform/…`: `createApi` puts `requireOperator` (`middleware/require-operator.ts`) in front of them, so a signed-in non-operator gets 404 before validation.
5. Run `pnpm api:spec` and commit the changed `docs/api/openapi.json`. A breaking change needs `/api/v2`.
