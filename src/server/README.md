# server

The composition root ([ADR-0015](../../docs/adr/0015-composition-root.md)): creates the `infra` adapters, builds the `application` use cases with them and hands those to `createApi`. It holds wiring only, no logic.

- **May import:** every layer.
- **Imported only by:** Next.js entry points in `src/app/` (route handlers, and Server Components through `session.ts` and `use-cases.ts`) and `src/instrumentation.ts`.
- `use-cases.ts`: use cases that Server Components call too (`myMemberships`, `organization`, `pendingInvitations`, and for the operator console `operatorCheck`, `allOrganizations`, `organizationDetails`), wired once and shared with `api.ts`, so pages make the same checks as the API.
- `units-of-work.ts` wires `TenantUnitOfWork`, `PlatformUnitOfWork` and `UserUnitOfWork` for the use cases that need them.
- `session.ts`: `getAuthContext()` (once per request) and `requireSignedIn(path)` for Server Components. They read the session cookies through the same verifier as the API and never write cookies; an expired session redirects through `/api/v1/auth/refresh`, a missing one to `/login?next=`.
- `auth.ts` builds the Supabase Auth adapter, the JWKS verifier ([ADR-0029](../../docs/adr/0029-api-managed-sessions-and-local-jwt-verification.md)) and the secret-key `AuthAdmin` ([ADR-0038](../../docs/adr/0038-supabase-secret-key-in-the-request-path.md)) on first use.
- `email.ts`: the `InvitationMailer`, invitation emails rendered by `src/i18n/emails/` and sent by the SMTP adapter, built on first use ([ADR-0037](../../docs/adr/0037-app-sent-staff-emails-over-smtp.md)).
- Nothing here may touch the database or read secrets at import: adapters get lazy getters such as `getDb`, so `next build` works without `DATABASE_URL` or the Supabase variables.
- `auth-flow.int.test.ts` runs the sign-in flow through `/api/v1` with the real adapters on the local stack.
- `isolation.int.test.ts` is the per-endpoint cross-tenant isolation suite ([ADR-0033](../../docs/adr/0033-tenant-addressed-api-paths.md)). It reads every route and its access class from the API's route registry and calls it with the real units of work as `notqueue_api`: a `tenant` route must answer 404 to a member of another tenant and to a staff member outside the venue scope; `user` and `public` routes must not return another tenant's IDs; a `platform` route must answer 401 without a session and 404 to members who aren't platform admins, and work for one who is. A `tenant` route needs a request recipe in `TENANT_REQUESTS`, a `platform` route one in `PLATFORM_REQUESTS`, or the suite fails. It also proves that an invitation token is found only under its own organization's ID ([ADR-0036](../../docs/adr/0036-invitation-tokens-addressed-by-organization.md)).
