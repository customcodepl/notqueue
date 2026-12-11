# ADR-0041: What a suspended organization or venue blocks, with one 403 answer

- **Status:** accepted
- **Date:** 2026-12-11
- **Related:** F-PLATFORM-CONSOLE (decision 4, deviation 8), F-PUBLIC-VENUE, F-QUEUE-JOIN, every later tenant feature, supersedes [ADR-0040](0040-what-suspension-blocks.md), [ADR-0014](0014-api-conventions.md), [ADR-0032](0032-authorization-model.md), [ADR-0033](0033-tenant-addressed-api-paths.md)

## Context
ADR-0040 set what suspension blocks and gave the problem code `organization_suspended` two statuses: 403 on members' tenant requests and 409 on previewing or accepting an invitation. The problem registry (ADR-0014) gives each code exactly one status, so clients can rely on the pair. The rest of ADR-0040 holds; the context it describes is unchanged: the operator suspends instead of deleting, every later feature must treat a suspended record the same way, and members should understand why they lost access.

## Decision
- **Suspended organization:** every tenant request by its members answers 403 `organization_suspended`, checked once in `runAs` with the membership; previewing or accepting one of its invitations answers 403 `organization_suspended` as well; `/me/memberships` and `/app` show it as suspended. The operator still sees and manages it.
- **Suspended venue:** its organization's staff still see and manage it, marked as suspended. Public flows (venue page, joining a queue) treat it as unavailable.
- Reactivation restores everything; suspension deletes nothing.

## Alternatives considered
- **409 for invitations under a code of their own (e.g. `invitation_unavailable`):** keeps "conflict with the resource's state", but clients handle two codes for one cause.
- **A status per route for one code:** breaks ADR-0014's one code, one status.
- **404 for a suspended organization, as if it didn't exist:** members wouldn't know why their access stopped.
- **Hiding suspended venues from staff:** an admin couldn't see what was suspended.
- **A check in each use case:** easy to forget in a new feature.

## Consequences
- **Positive:** one rule, one check point for staff access and one answer for clients to translate; suspension is fully reversible.
- **Negative / accepted trade-offs:** the 403 confirms the organization exists, but only to its members and to holders of a valid invitation link; customers in a suspended venue's queue lose access without a specific message.
- **Follow-ups:** F-PUBLIC-VENUE and F-QUEUE-JOIN refuse suspended venues and venues of suspended organizations; their plans state how live entries are handled.
