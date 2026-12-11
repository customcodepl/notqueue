# ADR-0042: Code review by a reviewer agent before opening a pull request

- **Status:** accepted
- **Date:** 2026-12-11
- **Related:** complements [ADR-0021](0021-documentation-review-by-a-reviewer-agent.md); every feature (baseline definition of done)

## Context
Before a PR, the author runs lint, typecheck, layer rules, `docs:check`, `i18n:check` and the tests, and since [ADR-0021](0021-documentation-review-by-a-reviewer-agent.md) a fresh-context agent reviews the docs. Nothing reviews the code itself until the product owner reads the PR. Many of the repository's rules can't be checked mechanically: permission checks in `runAs`, audit entries in the same transaction, no PII in payloads, business-day and timezone handling, plan and ADR conformance. Bugs have reached `main` and needed follow-up fixes (#40, #41). The author shares the blind spots of the change, and the product owner is a solo reviewer.

## Decision
Before every PR that Claude Code opens, the `gh pr create` hook asks for a read-only `code-reviewer` subagent next to `docs-reviewer`. It reads the branch's diff from a fresh context and reports correctness bugs and broken rules (CLAUDE.md conventions, accepted ADRs, the feature's approved plan) as `important` or `nit`, each with a failure scenario. Claude Code fixes each finding or answers it in the PR's "Code review" section. Like the docs reviewer, the agent's model is pinned by full ID and changed only together with a rerun of its replay test, and the review is never a required check.

## Alternatives considered
- **Author self-review only, or the built-in `/code-review` on request:** runs in the author's context or only when asked, and its prompt isn't versioned with the repository's rules.
- **One reviewer for docs and code:** a longer prompt with two jobs; each half gets less attention, and a change to one invalidates the other's replay.
- **The reviewer in GitHub Actions on every PR (`claude-code-action`):** rejected for the same reasons as in ADR-0021: an API key in a public repository and a cost per push.
- **A third-party review service:** another processor of the code, a subscription, and no knowledge of the repository's rules beyond what it infers.
- **More mechanical checks instead:** kept where a rule can be expressed (lint, dependency-cruiser, the isolation suite), but semantic rules like "this admin action is audited" don't fit a linter.

## Consequences
- **Positive:** bugs and broken conventions are caught from a fresh context before the PR; the product owner's review starts from a reviewed diff; the checklist of rules lives in one versioned prompt.
- **Negative / accepted trade-offs:** not deterministic, it can miss or misreport; one more agent run per PR, and again after fixes that change code; PRs opened outside Claude Code get no agent review.
- **Follow-ups:**
  - the `gh pr create` hook (`tools/docs-check/pr-hook.ts`) asks for both agents, and a retry passes only for the reviewed HEAD or Markdown-only changes since;
  - a replay set of past PRs that introduced bugs later fixed (the PRs behind #40 and #41, plus a clean PR with no expected findings), recorded in `tools/docs-check/README.md`; it is rerun whenever the agent's prompt or model changes;
  - CLAUDE.md (rule 5), the PR template ("Code review" section) and the baseline definition of done in ROADMAP follow this ADR.
