# server

The composition root ([ADR-0015](../../docs/adr/0015-composition-root.md)): creates the `infra` adapters, builds the `application` use cases with them and hands those to `createApi`. It holds wiring only, no logic.

- **May import:** every layer.
- **Imported only by:** Next.js entry points in `src/app/` (route handlers, and Server Components through `session.ts`) and `src/instrumentation.ts`.
- `units-of-work.ts` wires `TenantUnitOfWork`, `PlatformUnitOfWork` and `UserUnitOfWork` for the use cases that need them.
- `session.ts`: `getAuthContext()` (once per request) and `requireSignedIn(path)` for Server Components. They read the session cookies through the same verifier as the API and never write cookies; an expired session redirects through `/api/v1/auth/refresh`, a missing one to `/login?next=`.
- `auth.ts` builds the Supabase Auth adapter and the JWKS verifier on first use ([ADR-0029](../../docs/adr/0029-api-managed-sessions-and-local-jwt-verification.md)).
- Nothing here may touch the database or read secrets at import: adapters get lazy getters such as `getDb`, so `next build` works without `DATABASE_URL` or the Supabase variables.
- `auth-flow.int.test.ts` runs the sign-in flow through `/api/v1` with the real adapters on the local stack.
