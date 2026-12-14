# docs-check

Documentation checks ([ADR-0021](../../docs/adr/0021-documentation-review-by-a-reviewer-agent.md)), and the `gh pr create` hook that asks for the docs and code reviewers, with both reviewers' replays ([ADR-0042](../../docs/adr/0042-code-review-by-a-reviewer-agent.md)). TypeScript run with `tsx`, no dependencies; unit tests in the Vitest `unit` project.

## `pnpm docs:check`
Part of `pnpm check` and of the CI "Checks" job. Prints `file:line: message` per finding and fails if there are any.

| Check | Rule |
|---|---|
| `checks/links.ts` | Relative links point to existing files; `#anchors` match a heading (GitHub slugs). External URLs aren't fetched. |
| `checks/paths.ts` | Backticked repo paths exist, in living docs only (`LIVING_DOCS`); plans and ADRs record history. Placeholders and globs are skipped. |
| `checks/commands.ts` | CLAUDE.md "Commands" and `package.json` scripts list the same commands (`start` and `prepare` are exempt). |
| `checks/adr-index.ts` | Every ADR file has one row in `docs/adr/README.md` with the same title and status. |
| `checks/progress.ts` | FEATURES.md "Progress" and "Total" match the feature tables; `dropped` features don't count. |
| `checks/layer-readmes.ts` | Every folder directly under a `src/` layer is named as `` `folder/` `` in that layer's README (`src/app/` is exempt). |
| `checks/secrets.ts` | Every `secrets.X` and `vars.X` in `.github/workflows/` and every variable in `.env.example` is named in the README's "Secrets and variables" section (`GITHUB_TOKEN` is exempt). Names only, never values. |
| `doc-map.ts` (`checkDocMap`) | Every doc in `docs/doc-map.json` exists and every glob matches a file. |

## `pnpm docs:map`
A hint for the docs reviewer, not a gate: every doc that `docs/doc-map.json` maps to the branch's changes (against `origin/main`, plus uncommitted and new files), with all the changed files that require it and whether the doc itself changed. Tests, Markdown, e2e, fixtures and the lockfile never trigger it.

- `--hook`: the Claude Code `PreToolUse` hook in `.claude/settings.json` ([ADR-0021](../../docs/adr/0021-documentation-review-by-a-reviewer-agent.md), [ADR-0042](../../docs/adr/0042-code-review-by-a-reviewer-agent.md)). The first `gh pr create` for a branch state (HEAD) is denied and asks for the docs-reviewer and code-reviewer agents (see "Docs reviewer" and "Code reviewer" below), with this list as a hint; it is denied even when nothing is mapped, because docs also depend on other docs. The retry for the same HEAD goes through. A later HEAD goes through too if everything changed since the reviewed HEAD is Markdown outside `.claude/` (the docs review's own fixes; Markdown under `.claude/` is agent prompts and commands) and the reviewed HEAD is its ancestor; any other new commit asks again. `shell-command.ts` reads the command twice. Any command that mentions the PR command reaches the decision, so nothing slips past: the words `gh pr create` (or `gh pr new`, its alias) anywhere, quoted word by word or with gh's flags between them (`gh -R owner/repo pr create`). A review is recorded only for a plain one: in the command's own text (heredoc bodies, quoted strings and comments blanked), the command is one line with spaces between its words (no tab, line break or other white space, so the `ask` rules below surely match it too), every part between `;`, `&&`, `||`, `|` and `&` (redirections such as `2>&1` and `&>` don't split; a pipe does, so `git push 2>&1 | tail` before it is refused) is `git push …` or the PR command itself, optionally after variable assignments (`GH_REPO=…`), `env`, `command`, `time`, `nohup`, `exec` or `sudo`, with no unquoted `$(…)` or backtick. Text in quotes passed to it is fine (`--body "$(cat body.md)"`; a long body goes through `--body-file`), unless a substitution in it commits or otherwise moves HEAD. Every other mention is denied without recording a review, with a message for the case: a commit, merge, pull or other HEAD change before it (the hook runs before the whole command, so it would review the branch without those commits), a `cd` (the hook checks the directory the command starts in), a command over several lines or with a tab, or anything else (text in a string or heredoc, `then gh pr create`, `bash -c`); the message asks for `gh pr create` as a command of its own, only `git push` before it. A false match therefore never counts as the review request, and a form the reader doesn't know is refused, not let through. The hook works at the root of the repository the command starts in (`cwd` from the hook input), so a worktree is reviewed at its own HEAD and a subdirectory reads the root's doc map. The last reviewed HEAD is kept in the git directory's `docs-review` (per clone and worktree, never committed); changes since it are listed without rename detection, so a code file renamed to Markdown doesn't pass as a Markdown fix. If the hook fails on a command that mentions `gh pr create`, it denies it and says so (fails closed); if the script can't start at all, the command in `.claude/settings.json` denies any command containing the words `gh pr create` / `gh pr new`, gh's flags between them included. Commands that don't mention them are never blocked; one that only mentions them (a commit message, a heredoc, a `grep` for the phrase) is denied every time, so pass such text through a file. Gaps that stay: a hook that runs past its 60-second timeout is a hook error to Claude Code, which then runs the command without the review (the `ask` rules still ask the user first for a one-line command with plain spaces between the words). Separately from the hook, the `ask` rules in `.claude/settings.json` ask for approval before any command that contains `gh`, then `pr`, then `create`, `new` or `merge` (wildcards around and between the words, so flags, a path to `gh` and prefixes are covered); they may also ask for an unrelated command with those words in that order. Decision logic: `pr-hook.ts`.

## Changing the rules
- A new doc that describes a folder: add the glob and the doc to `docs/doc-map.json`.
- A new living doc: add it to `LIVING_DOCS` in `checks/paths.ts`.
- A new `src/` layer: add it to `LAYERS` in `checks/layer-readmes.ts`.

## Docs reviewer
`.claude/agents/docs-reviewer.md` is the read-only agent that the `gh pr create` hook asks for ([ADR-0021](../../docs/adr/0021-documentation-review-by-a-reviewer-agent.md)). Its model is pinned by full ID. Changing the model or the prompt means rerunning the replay below and recording the result here.

**Replay.** Run the agent on the merged PRs below, each in a detached worktree at its merge commit, with the previous `main` commit as the base. Paste the agent's instructions into the prompt instead of pointing at this checkout: the checkout's newer commits and plans give the answers away. The run passes when every expected finding is reported, and the docs-only PR gets no false finding (true findings are fine).

| PR | Expected findings |
|---|---|
| #16 | The README `pnpm check` comment doesn't list `i18n:check` |
| #17 | `VERCEL_AUTOMATION_BYPASS_SECRET` is missing from the secrets table; the Stage 0 scope in ROADMAP doesn't name the new feature |
| #24 | The README status line still says Stage 0 is in progress |
| #25 | None (docs-only) |

**Last result (2026-11-12): `claude-opus-5-5` pinned.**
- `claude-opus-5-5` passed all four runs. It also found true issues outside the list: `src/i18n/README.md` still placing `LocalizedText` there, the CLAUDE.md "Time" rule naming next-intl formatters instead of `src/i18n/format.ts`, and the Vercel Pro timing for Cron.
- `claude-sonnet-5-5` reported every expected finding. Twice it read the newer checkout despite an explicit rule not to, so its #17 result doesn't count.

## Code reviewer
`.claude/agents/code-reviewer.md` is the read-only agent that the `gh pr create` hook asks for next to the docs reviewer ([ADR-0042](../../docs/adr/0042-code-review-by-a-reviewer-agent.md)). Its model is pinned by full ID. Changing the model or the prompt means rerunning the replay below and recording the result here.

**Replay.** Run the agent on the merged PRs below, each in a detached worktree at its merge commit, with the previous `main` commit as the base, and tell it to read only that worktree. A session loads agent definitions when it starts, so after editing the prompt, start a new session or give a `general-purpose` agent on the same model the prompt's body to follow.

| PR | Expected findings |
|---|---|
| #13 | A PR command chained after `git commit` passes the hook, which runs before the commit and reviews the branch without it (fixed in #23) |
| #17 | `${DEPLOY_SHA:0:7}` runs in a container step, whose default shell `sh` has no substring expansion (fixed in #19) |
| #38 | `SUPABASE_SECRET_KEY` is used without checking its form, so a publishable key fails only as `auth_unavailable` on the first invitation (fixed in #40) |
| #33 | None (clean) |

**Last result (2026-12-11): `claude-opus-5-5`, not passed.** Two runs: the first prompt, then with the "Tooling, CI and scripts" and "Configuration and secrets" items added.
- Neither run reported any of the three expected findings. #33 had no findings in either run.
- True findings outside the list, in both runs: in #13, a prefix such as `GH_REPO=…` before the PR command slips past `PR_CREATE`, and the hook fails open with no message; in #17, the workflow runs the deployed commit's code (setup action, Playwright config, install scripts) with the bypass secret; in #38, two concurrent invitations to one address end in a 500 whose Drizzle error carries the email to Sentry. All were fixed after the replay (F-FOUND-DOCS-REVIEWER deviation 10, F-FOUND-PREVIEW-E2E deviation 7, F-FOUND-PIPELINE deviation 13, F-AUTH-INVITES deviation 13).
- So the agent finds application bugs and broken conventions, but not environment semantics (the shell a step runs in, the moment a hook sees the branch). The review stays advisory (ADR-0042); a better prompt or model must pass this replay before it replaces this one.
