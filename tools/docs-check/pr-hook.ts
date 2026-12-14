import { type DocReviewItem, formatDocReview } from "./doc-map";
import {
  changesDirectory,
  commandTexts,
  hasLineBreakOrTab,
  isPlainPrCreate,
  mentionsPrCreate,
  movesHead,
} from "./shell-command";

const OWN_COMMAND =
  "Nothing was recorded. Run gh pr create as a command of its own (only git push may come before it).";

/** Why a command that mentions `gh pr create` but isn't a plain one is refused. */
function notPlainReason(command: string): string {
  // Only when the PR command is in the command's own text, not in a string
  // or a heredoc (a commit whose message mentions it is no PR command).
  const runsIt = commandTexts(command).some(mentionsPrCreate);
  // The hook runs before the whole command: a commit or a cd before the PR
  // would be missing from the review, or reviewed on another branch.
  if (runsIt && movesHead(command)) {
    return `Review (ADR-0021, ADR-0042): this command changes HEAD before gh pr create, so the reviews would miss those commits. Commit and push first. ${OWN_COMMAND}`;
  }
  if (runsIt && changesDirectory(command)) {
    return `Review (ADR-0021, ADR-0042): this command changes directory, and the hook checks the branch of the directory the command starts in. Change directory in a command of its own. ${OWN_COMMAND}`;
  }
  if (runsIt && hasLineBreakOrTab(command)) {
    return `Review (ADR-0021, ADR-0042): this command spans several lines or contains a tab, and only a one-line command with spaces between the words is recorded. Pass a long body with --body-file. ${OWN_COMMAND}`;
  }
  return `Review (ADR-0021, ADR-0042): this command mentions gh pr create, but the hook can't read it as a plain one: the words sit in a string, a heredoc or a comment, or the command does more than git push and gh pr create. ${OWN_COMMAND} If it only mentions it, put that text in a file first and pass the file (e.g. git commit -F <file>).`;
}

export type PrHookDecision =
  | { action: "ignore" }
  | { action: "allow"; stamp?: string }
  | { action: "deny"; stamp?: string; reason: string };

/** Why the hook refuses `gh pr create` when it can't decide (it fails closed). */
export function hookFailureReason(error: unknown): string {
  const detail = error instanceof Error ? error.message : String(error);
  return [
    `Reviews before opening the PR: the hook that checks them failed (${detail}), so gh pr create is refused.`,
    "Run the docs-reviewer and code-reviewer agents on this branch and handle their findings, then ask the user to open the PR or to fix the hook (pnpm docs:map --hook).",
  ].join("\n");
}

/**
 * The Claude Code hook before `gh pr create` (ADR-0021, ADR-0042): the first
 * attempt for a branch state (HEAD) is denied and asks for the docs-reviewer
 * and code-reviewer agents, with the doc map as a hint. The retry for the same HEAD goes through, and
 * so does a later HEAD whose only changes since the review are Markdown
 * (the docs review's own fixes), except under `.claude/`, where Markdown is
 * agent prompts and commands. Any other new commit asks again.
 */
export function prHookDecision(input: {
  command: string;
  head: string;
  stamp: string | undefined;
  /** Files changed from the stamp to HEAD; undefined if the stamp isn't an ancestor. */
  changedSinceStamp: string[] | undefined;
  review: DocReviewItem[];
}): PrHookDecision {
  if (!mentionsPrCreate(input.command)) return { action: "ignore" };
  // Anything but a plain PR command is refused without a stamp: a mention
  // must not count as the review request, and the hook checks the HEAD of
  // the directory the command starts in, before any of it runs.
  if (!isPlainPrCreate(input.command)) {
    return { action: "deny", reason: notPlainReason(input.command) };
  }
  if (input.stamp === input.head) return { action: "allow" };
  if (
    input.changedSinceStamp?.length &&
    input.changedSinceStamp.every(
      (file) => file.endsWith(".md") && !file.startsWith(".claude/"),
    )
  ) {
    return { action: "allow", stamp: input.head };
  }
  const hint = formatDocReview(input.review).map((line) => `- ${line}`);
  return {
    action: "deny",
    stamp: input.head,
    reason: [
      "Reviews before opening the PR: run the docs-reviewer agent (subagent_type docs-reviewer, ADR-0021) and the code-reviewer agent (subagent_type code-reviewer, ADR-0042) on this branch, in parallel, with the feature ID if there is one.",
      'Fix each finding, or say why it needs no change: docs findings in the PR\'s "Docs" section, code findings in its "Code review" section. Commit and push the fixes, then run gh pr create again.',
      ...(hint.length > 0
        ? [
            "Docs that docs/doc-map.json maps to this branch (a hint, not the limit):",
            ...hint,
          ]
        : []),
    ].join("\n"),
  };
}
