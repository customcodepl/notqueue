import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

import { docReview, formatDocReview, readDocMap } from "./doc-map";
import { hookFailureReason, prHookDecision } from "./pr-hook";
import { gitRepo } from "./repo";
import { mentionsPrCreate } from "./shell-command";

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, encoding: "utf8" })
    .split("\n")
    .filter(Boolean);

/**
 * The branch against its merge base with origin/main, plus uncommitted and
 * new files. Without rename detection, so a moved file counts at both paths.
 */
function branchChanges(cwd: string): string[] {
  return [
    ...new Set([
      ...git(cwd, "diff", "--name-only", "--no-renames", "origin/main...HEAD"),
      ...git(cwd, "diff", "--name-only", "--no-renames", "HEAD"),
      ...git(cwd, "ls-files", "--others", "--exclude-standard"),
    ]),
  ];
}

/** Files changed from `stamp` to `head`, or undefined if `stamp` isn't an ancestor. */
function changesSince(
  cwd: string,
  stamp: string,
  head: string,
): string[] | undefined {
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", stamp, head], { cwd });
    // A code file renamed to Markdown must not pass as a Markdown-only fix.
    return git(cwd, "diff", "--name-only", "--no-renames", stamp, head);
  } catch {
    return undefined;
  }
}

function review(cwd: string) {
  return docReview(branchChanges(cwd), readDocMap(gitRepo(cwd)));
}

function deny(reason: string) {
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: reason,
      },
    }),
  );
}

/**
 * Claude Code PreToolUse hook (.claude/settings.json). Denies the first
 * `gh pr create` per HEAD and asks for the docs and code reviewers. Runs in
 * the command's working directory (a worktree has its own HEAD). Never
 * breaks other commands; for `gh pr create` it fails closed.
 */
function hook() {
  let command = "";
  try {
    const input = JSON.parse(readFileSync(0, "utf8")) as {
      cwd?: string;
      tool_input?: { command?: string };
    };
    command = input.tool_input?.command ?? "";
    if (!mentionsPrCreate(command)) return;
    // The repository's root from the command's directory: a subdirectory
    // reads the root's doc map, a worktree its own HEAD.
    const cwd =
      git(input.cwd || process.cwd(), "rev-parse", "--show-toplevel")[0] ?? "";
    // Per clone, outside the work tree: never committed.
    const stampFile =
      git(
        cwd,
        "rev-parse",
        "--path-format=absolute",
        "--git-path",
        "docs-review",
      )[0] ?? "";
    let stamp: string | undefined;
    try {
      stamp = readFileSync(stampFile, "utf8").trim();
    } catch {
      stamp = undefined;
    }
    const head = git(cwd, "rev-parse", "HEAD")[0] ?? "";
    const decision = prHookDecision({
      command,
      head,
      stamp,
      changedSinceStamp: stamp ? changesSince(cwd, stamp, head) : undefined,
      review: review(cwd),
    });
    if (decision.action !== "ignore" && decision.stamp) {
      writeFileSync(stampFile, `${decision.stamp}\n`);
    }
    if (decision.action === "deny") deny(decision.reason);
  } catch (error) {
    // Only a command that may be gh pr create is refused.
    if (mentionsPrCreate(command)) {
      deny(hookFailureReason(error));
    }
  }
}

/**
 * `pnpm docs:map`: every mapped doc that the branch's changes require, with
 * all the changed files. `--hook`: the Claude Code hook above.
 */
function main(args: string[]) {
  if (args.includes("--hook")) return hook();
  const lines = formatDocReview(review(process.cwd()));
  if (lines.length === 0) {
    console.log("No mapped docs to review.");
    return;
  }
  console.log(
    "Docs mapped to this branch (ADR-0021; the docs-reviewer agent checks beyond them):",
  );
  for (const line of lines) console.log(`- ${line}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2));
}
