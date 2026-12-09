# application

Use cases that orchestrate the domain: authorization checks, transactions, writing domain events to the outbox. Depends on ports (interfaces) that `infra` implements.

- **May import:** `core`.
- **Must not import:** `infra`, `api`, `app`, `i18n`.

## Folders
- `ports/`: interfaces that `infra` implements: `EventOutbox`, `DatabaseHealth`, `ErrorReporter`, `AuthProvider` and `AccessTokenVerifier` ([ADR-0029](../../docs/adr/0029-api-managed-sessions-and-local-jwt-verification.md)), and the units of work every database use case runs in: `TenantUnitOfWork` and `PlatformUnitOfWork` ([ADR-0022](../../docs/adr/0022-database-roles-and-tenant-scoped-transactions.md)), `UserUnitOfWork` ([ADR-0030](../../docs/adr/0030-user-scoped-transactions.md)).
- One folder per area for its use cases, e.g. `health/` (`checkHealth`, behind `/api/v1/health`) and `auth/` (`signInWithPassword` and `completeEmailLink`, which create the profile on first sign-in, `sendSignInLink`, `sendPasswordReset`, `changePassword`, `signOut`, `getMe`).
- `authz/`: the authorization errors (`NotAMemberError`, `NotFoundError`, `ForbiddenError`) and `requirePermission`, which use cases call on `ctx.actor` from `TenantUnitOfWork.runAs`; `listMyMemberships`, the user's organizations and venues ([ADR-0032](../../docs/adr/0032-authorization-model.md)).
- `tenancy/`: `getOrganization` and `getVenue`, a member's reads of their organization and venues (F-AUTH-RBAC).
- `platform/` (from F-PLATFORM-CONSOLE) is the `platform` module: the only use cases allowed `PlatformUnitOfWork`, so the only ones that may query across tenants.
