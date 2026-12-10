# application

Use cases that orchestrate the domain: authorization checks, transactions, writing domain events to the outbox. Depends on ports (interfaces) that `infra` implements.

- **May import:** `core`.
- **Must not import:** `infra`, `api`, `app`, `i18n`.

## Folders
- `ports/`: interfaces that `infra` implements: `EventOutbox`, `AuditLog` and `PlatformAuditLog` ([ADR-0034](../../docs/adr/0034-append-only-audit-log-written-in-the-action-transaction.md)), `DatabaseHealth`, `ErrorReporter`, `AuthProvider` and `AccessTokenVerifier` ([ADR-0029](../../docs/adr/0029-api-managed-sessions-and-local-jwt-verification.md)), `AuthAdmin` ([ADR-0038](../../docs/adr/0038-supabase-secret-key-in-the-request-path.md)), `EmailSender` and `InvitationMailer` ([ADR-0037](../../docs/adr/0037-app-sent-staff-emails-over-smtp.md)), `InvitationScope` (one organization's invitations, provided by a member's tenant transaction and by the operator's per-organization scope), and the units of work every database use case runs in: `TenantUnitOfWork` and `PlatformUnitOfWork` ([ADR-0022](../../docs/adr/0022-database-roles-and-tenant-scoped-transactions.md)), `UserUnitOfWork` ([ADR-0030](../../docs/adr/0030-user-scoped-transactions.md)).
- One folder per area for its use cases, e.g. `health/` (`checkHealth`, behind `/api/v1/health`) and `auth/` (`signInWithPassword` and `completeEmailLink`, which create the profile on first sign-in, `sendSignInLink`, `sendPasswordReset`, `changePassword`, `signOut`, `getMe`).
- `audit/`: `auditedPlatformWork`, which the platform unit of work runs every transaction through, and `UnauditedPlatformWorkError` when the work recorded nothing ([ADR-0035](../../docs/adr/0035-every-platform-transaction-is-audited.md)).
- `authz/`: the authorization errors (`NotAMemberError`, `NotFoundError`, `ForbiddenError`) and `requirePermission`, which use cases call on `ctx.actor` from `TenantUnitOfWork.runAs`; `listMyMemberships`, the user's organizations and venues ([ADR-0032](../../docs/adr/0032-authorization-model.md)).
- `invitations/`: `createInvitation`, `listInvitations`, `resendInvitation` and `revokeInvitation` for members with `staff.manage`, over the shared rules in `invitation-core.ts`, which run in any `InvitationScope` ([F-PLATFORM-CONSOLE](../../docs/features/F-PLATFORM-CONSOLE/plan.md) decision 5); `previewInvitation` and `acceptInvitation` for the token holder, which run in the organization from the link and accept through `TenantUnitOfWork.runAsInvitee` ([ADR-0036](../../docs/adr/0036-invitation-tokens-addressed-by-organization.md)); their errors; `testing.ts`, an in-memory unit of work for unit tests.
- `tenancy/`: `getOrganization` and `getVenue`, a member's reads of their organization and venues (F-AUTH-RBAC).
- `platform/` (from F-PLATFORM-CONSOLE) is the `platform` module: the only use cases allowed `PlatformUnitOfWork`, so the only ones that may query across tenants.
