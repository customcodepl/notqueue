# core

Pure domain: entities, value objects, state machines, domain events and policies (e.g. ETA, ticket numbering).

- **May import:** nothing outside `core`.
- **Must not import:** framework or I/O packages (`next`, `react`, `drizzle-orm`, `@supabase/*`, `hono`).
- Never reads the system clock: time comes from an injected `Clock` or a parameter.
- Fully unit-testable without mocks of infrastructure.

## Folders
- `audit/`: `AuditActor`, `AuditRecord` and their checks, the shape of an audit log entry ([ADR-0034](../../docs/adr/0034-append-only-audit-log-written-in-the-action-transaction.md)).
- `auth/`: email normalization, `UserId`, `AuthIdentity` and `Profile` ([ADR-0029](../../docs/adr/0029-api-managed-sessions-and-local-jwt-verification.md), [ADR-0030](../../docs/adr/0030-user-scoped-transactions.md)), the password policy and the post-sign-in redirect sanitizer.
- `authz/`: roles, the permission map, venue scope and `authorize` for an `Actor` ([ADR-0032](../../docs/adr/0032-authorization-model.md)).
- `design/`: WCAG 2 contrast ratio, OKLCH conversion and `adjustAccent`, which makes a venue accent safe for the runtime `brand` token in light and dark mode ([ADR-0023](../../docs/adr/0023-venue-branding-logo-and-accent-color.md), [ADR-0026](../../docs/adr/0026-accessibility-target-wcag-aa-plus-aaa-status-contrast.md)).
- `events/`: `DomainEvent`, the shape every state change writes to the outbox ([ADR-0006](../../docs/adr/0006-transactional-outbox.md)).
- `invitations/`: `Invitation`, its state machine (`pending` → `accepted` | `revoked`, expiry derived), the invitation terms, and the invitation token, its hash and the link fragment ([ADR-0036](../../docs/adr/0036-invitation-tokens-addressed-by-organization.md)).
- `i18n/`: the supported locales and `LocalizedText` with its fallback resolver ([ADR-0019](../../docs/adr/0019-locales-and-localized-text-in-core.md)).
- `tenancy/`: organizations and venues (`Venue`, `VenueSettings` and their defaults), branded `OrgId` / `VenueId`, the venue slug rule, contact-field policies and `TimeOfDay`; status changes (`statusChange`, [ADR-0041](../../docs/adr/0041-suspension-answers-403-everywhere.md)), `RetentionDays` (1–365), `isTimeZone` (IANA names, no offsets) and the name rule for organizations and venues (F-PLATFORM-CONSOLE).
- `time/`: the `Clock` port and `FakeClock` for tests.
