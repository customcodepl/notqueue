// What a Bash command runs, for the hook before `gh pr create` (ADR-0021,
// ADR-0042). Two readings. `mentionsPrCreate` finds the words anywhere,
// quoted or with gh's flags between them, so nothing slips past.
// `isPlainPrCreate` reads the command's own text (quoted strings and comments
// blanked) and accepts only `git push …` and the PR command itself, on one
// line with plain spaces (which the `ask` rules match too), so the HEAD the hook checks is the one the PR is opened
// from. The hook records a review only for a plain one and refuses every
// other mention: a best effort, not a shell parser, so whatever it can't read
// is refused, never let through.

const SHELL_STRING =
  /(?:^|[\s;&|(])(?:(?:ba|z|da)?sh(?:\s+-\w+)*\s+-\w*c|eval)\s*$/;
// `<<EOF`, `<<-EOF`, `<<'END-MSG'`, `<<"EOF"`, `<<\EOF`.
const HEREDOC = /^<<(-?)\s*(?:(['"])([^'"\n]+)\2|\\?([A-Za-z_][\w-]*))/;
const MAX_DEPTH = 3;

/**
 * The end of a double-quoted string that opens at `start`, and the command
 * substitutions in it (`"$(cmd "a")"` quotes inside quotes).
 */
function doubleQuoted(
  command: string,
  start: number,
): { end: number; substitutions: string[] } {
  const substitutions: string[] = [];
  let j = start + 1;
  while (j < command.length && command[j] !== '"') {
    if (command[j] === "\\") {
      j += 2;
    } else if (command.startsWith("$(", j)) {
      const end = substitutionEnd(command, j + 2);
      substitutions.push(command.slice(j + 2, end));
      j = end + 1;
    } else {
      j += 1;
    }
  }
  return { end: j, substitutions };
}

/** The index of the `)` that closes a `$(` whose text starts at `start`. */
function substitutionEnd(command: string, start: number): number {
  let depth = 1;
  let j = start;
  while (j < command.length) {
    const char = command[j]!;
    if (char === "\\") {
      j += 2;
      continue;
    }
    if (char === "'") {
      const end = command.indexOf("'", j + 1);
      j = end === -1 ? command.length : end + 1;
      continue;
    }
    if (char === '"') {
      j = doubleQuoted(command, j).end + 1;
      continue;
    }
    if (char === "(") depth += 1;
    if (char === ")" && --depth === 0) return j;
    j += 1;
  }
  return command.length;
}

/** The command's own text, then every `sh -c` / `eval` string in it, each blanked the same way. */
export function commandTexts(command: string, depth = 0): string[] {
  let out = "";
  const nested: string[] = [];
  const heredocs: { delimiter: string; tabs: boolean }[] = [];
  let i = 0;

  const quoted = (content: string, blank: string) => {
    if (depth < MAX_DEPTH && SHELL_STRING.test(out)) nested.push(content);
    out += blank;
  };

  while (i < command.length) {
    const char = command[i]!;
    const rest = command.slice(i);

    if (char === "\\" && command[i + 1] === "\n") {
      out += " ";
      i += 2;
    } else if (char === "\\") {
      out += rest.slice(0, 2);
      i += 2;
    } else if (char === "'") {
      const end = command.indexOf("'", i + 1);
      const stop = end === -1 ? command.length : end;
      quoted(command.slice(i + 1, stop), "''");
      i = stop + 1;
    } else if (char === '"') {
      const { end, substitutions } = doubleQuoted(command, i);
      // A substitution inside quotes still runs: it is a command.
      if (depth < MAX_DEPTH) nested.push(...substitutions);
      quoted(command.slice(i + 1, end), '""');
      i = end + 1;
    } else if (char === "#" && (out === "" || /\s$/.test(out))) {
      const end = command.indexOf("\n", i);
      i = end === -1 ? command.length : end;
    } else if (rest.startsWith("<<<")) {
      out += "<<<";
      i += 3;
    } else if (HEREDOC.test(rest)) {
      const [match, dash, , quotedDelimiter, bareDelimiter] =
        HEREDOC.exec(rest)!;
      heredocs.push({
        delimiter: (quotedDelimiter ?? bareDelimiter)!,
        tabs: dash === "-",
      });
      out += "<<''";
      i += match.length;
    } else if (char === "\n" && heredocs.length > 0) {
      // The bodies start on the next line, one after another.
      out += "\n";
      i += 1;
      for (const { delimiter, tabs } of heredocs.splice(0)) {
        while (i < command.length) {
          const end = command.indexOf("\n", i);
          const stop = end === -1 ? command.length : end;
          const line = command.slice(i, stop);
          i = stop + 1;
          if ((tabs ? line.replace(/^\t+/, "") : line) === delimiter) break;
        }
      }
    } else {
      out += char;
      i += 1;
    }
  }

  return [out, ...nested.flatMap((text) => commandTexts(text, depth + 1))];
}

// Where a command starts, then what may stand before the program: variable
// assignments and wrappers that run the rest as a command.
const START = String.raw`(?:^|[;&|(\n\`]|\$\()\s*`;
const PREFIX = String.raw`(?:(?:[A-Za-z_]\w*=\S*|env(?:\s+-\S+)*|command|time|nohup|exec|sudo)\s+)*`;

// gh's own flags may stand between the words: `gh -R o/r pr create`,
// `gh pr --repo o/r create`. A flag's value is any word but the next one.
const flags = (next: string) =>
  String.raw`(?:\s+-\S+(?:\s+(?!-|(?:${next})(?!\S))\S+)?)*`;
// `gh pr new` is gh's alias for `gh pr create`.
const PR_WORDS = String.raw`(?:\S*/)?gh${flags("pr")}\s+pr${flags("create|new")}\s+(?:create|new)\b`;

const MENTIONS_PR_CREATE = new RegExp(String.raw`(?:^|[^\w/-])${PR_WORDS}`);
const PLAIN_PART = new RegExp(
  String.raw`^${PREFIX}(?:${PR_WORDS}|(?:\S*/)?git\s+push\b)`,
);
const PR_PART = new RegExp(String.raw`^${PREFIX}${PR_WORDS}`);
const CHANGES_DIRECTORY = new RegExp(`${START}${PREFIX}(?:cd|pushd|popd)\\b`);

// Git commands that move HEAD.
const MOVES_HEAD = new RegExp(
  `${START}${PREFIX}(?:\\S*/)?git\\s+(?:-[Cc]\\s+\\S+\\s+)*(?:commit|merge|revert|cherry-pick|rebase|pull|am)\\b`,
);

/**
 * Whether `gh pr create` (or `gh pr new`) appears anywhere in the command,
 * in a string, quoted word by word or with gh's flags between the words.
 */
export function mentionsPrCreate(command: string): boolean {
  return MENTIONS_PR_CREATE.test(
    command.replaceAll("\\\n", " ").replaceAll(/["'\\]/g, ""),
  );
}

/**
 * Whether the command does nothing but `git push …` and the PR command, on
 * one line with no tab: in its own text, every part between `;`, `&&`, `||`,
 * `|` and `&` is one of them, none runs an unquoted substitution, and one is
 * the PR. Text in quotes (`--body "$(cat body.md)"`) is fine, as long as no
 * substitution in it moves HEAD before gh runs; a heredoc spans lines, so a
 * long body goes through `--body-file`.
 */
export function isPlainPrCreate(command: string): boolean {
  const [text = ""] = commandTexts(command);
  const parts = text
    // Redirections such as 2>&1, &> and &>> are not separators.
    .replaceAll(/\d*[<>]&\d*-?|&>>?/g, " ")
    .split(/&&|\|\||[;|&\n]/)
    .map((part) => part.trim())
    .filter(Boolean);
  return (
    // One line with spaces only, so the `ask` rules in .claude/settings.json
    // (`*gh *pr *create*`) match it too.
    !hasLineBreakOrTab(command) &&
    parts.length > 0 &&
    parts.every((part) => PLAIN_PART.test(part) && !/\$\(|`/.test(part)) &&
    parts.some((part) => PR_PART.test(part)) &&
    !movesHead(command)
  );
}

/**
 * Whether the command spans several lines or contains a tab or any other
 * white space than a plain space (a vertical tab, a no-break space…).
 */
export function hasLineBreakOrTab(command: string): boolean {
  return /[^\S ]/.test(command);
}

/** Whether the command runs a git command that moves HEAD (for the message). */
export function movesHead(command: string): boolean {
  return commandTexts(command).some((text) => MOVES_HEAD.test(text));
}

/** Whether the command changes directory: `cd`, `pushd`, `popd` (for the message). */
export function changesDirectory(command: string): boolean {
  return commandTexts(command).some((text) => CHANGES_DIRECTORY.test(text));
}
