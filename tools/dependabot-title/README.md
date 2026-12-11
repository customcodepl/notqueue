# dependabot-title

Shortens a Dependabot PR title that passes the 72-character header limit of commitlint (CLAUDE.md "Commits"), because Dependabot's titles can't be configured. TypeScript run with `tsx`, no dependencies. Unit tests in the Vitest `unit` project.

## In the PR title workflow
`.github/workflows/pr-title.yml` runs `cli.ts` for PRs opened by `dependabot[bot]` only. The title comes from the `PR_TITLE` environment variable, never from an argument the shell could expand. If the shortened title differs, the workflow sets it with `gh pr edit` and lints it in the same job: an edit made with `GITHUB_TOKEN` starts no new run.

## How it shortens
Only as far as needed, in this order, stopping as soon as the title fits:
1. drops ` in the <group> group across <n> director(y|ies)`;
2. drops a trailing ` in /<directory>`;
3. turns ` from <old> to <new>` into ` to <new>`.

A title that still doesn't fit is left to fail the check, to be shortened by hand.
