# ADR-0040: What a suspended organization or venue blocks

- **Status:** superseded by [ADR-0041](0041-suspension-answers-403-everywhere.md)
- **Date:** 2026-12-10
- **Related:** F-PLATFORM-CONSOLE (decision 4), F-PUBLIC-VENUE, F-QUEUE-JOIN, every later tenant feature, [ADR-0032](0032-authorization-model.md), [ADR-0033](0033-tenant-addressed-api-paths.md)

## Context
The operator suspends organizations and venues instead of deleting them (no deletion in v1), for example after a contract ends or a payment fails, and may reactivate them later. Every later feature, staff and public alike, has to treat a suspended record the same way, or a suspended tenant keeps working through whichever endpoint forgot. Members should understand why they lost access, while customers need no explanation.

## Decision
- **Suspended organization:** every tenant request by its members answers 403 `organization_suspended`, checked once in `runAs` with the membership; its invitations can't be previewed or accepted (409 `organization_suspended`); `/me/memberships` and `/app` show it as suspended. The operator still sees and manages it.
- **Suspended venue:** its organization's staff still see and manage it, marked as suspended. Public flows (venue page, joining a queue) treat it as unavailable.
- Reactivation restores everything; suspension deletes nothing.

## Alternatives considered
- **404 for a suspended organization, as if it didn't exist:** members wouldn't know why their access stopped.
- **Hiding suspended venues from staff:** an admin couldn't see what was suspended.
- **A check in each use case:** easy to forget in a new feature.

## Consequences
- **Positive:** one rule and one check point for staff access; suspension is fully reversible.
- **Negative / accepted trade-offs:** the 403 confirms the organization exists, but only to its own members; customers in a suspended venue's queue lose access without a specific message.
- **Follow-ups:** F-PUBLIC-VENUE and F-QUEUE-JOIN refuse suspended venues and venues of suspended organizations; their plans state how live entries are handled.
