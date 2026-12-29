# ADR-0043: Web performance budgets, checked in a lab test in CI

- **Status:** accepted
- **Date:** 2026-12-29
- **Related:** F-DESIGN-SYSTEM (decision 12), every UI feature, F-RELEASE-READINESS, ROADMAP question 25, [DESIGN.md §1](../DESIGN.md#1-surfaces--user-contexts), [ADR-0024](0024-ui-foundation-shadcn-and-two-layer-tokens.md)

## Context
Customers open the join and status pages from a QR code, on their own phone, often in an in-app browser on a poor connection. DESIGN.md set two budgets for those pages, JS ≤ 100 KB gzip and LCP < 2.5 s, but nothing measured them. The home page already loads 221 KB of JS, 170 KB of it Next.js 16 and React 19 alone (F-FOUND-PIPELINE deviation 7, F-FOUND-I18N deviation 6), so the JS budget can't be met, and responsiveness (INP) and layout shift (CLS) had no target at all. There are no real users before the first client, so field data can't guide the work yet.

## Decision
Every surface targets the "good" Core Web Vitals thresholds at the 75th percentile: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1. Public pages have a JS budget of 250 KB gzip per page. A Playwright spec checks the production build in CI, in Chromium with mobile emulation (4G network, 4× CPU slowdown), and fails a page over any of: its scripts' gzip size, CLS, LCP, or the longest event duration of its main interaction as a proxy for INP. Each feature that adds a public page adds it to the spec. Field measurement waits for real users (ROADMAP question 25).

## Alternatives considered
- **Lighthouse CI:** standard reports, but its own Chrome and config in the Playwright image, slower, and a score instead of our thresholds.
- **Report-only checks:** no flaky failures, but a regression merges unnoticed.
- **Field measurement now (Vercel Speed Insights or a `web-vitals` endpoint):** real data, but there are no users yet, and the data flow and subprocessor need a decision of their own.
- **Keep 100 KB:** unreachable with the framework baseline, so the check would always fail or be ignored.

## Consequences
- **Positive:** a size or rendering regression fails the PR that causes it; targets cover responsiveness and layout shift, not only load.
- **Negative / accepted trade-offs:** lab timings on shared runners are noisier than byte counts, and lab INP is a proxy; the budget allows more JS than the original goal.
- **Follow-ups:**
  - DESIGN.md §1 holds the targets and the budget.
  - Each Radix component or library added to a public page is checked by the spec (ADR-0024).
  - The JS budget is revisited after F-QUEUE-JOIN, with the real join page.
  - F-RELEASE-READINESS answers ROADMAP question 25 before go-live.
