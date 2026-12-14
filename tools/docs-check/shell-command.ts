// What a Bash command runs, for the hook before `gh pr create` (ADR-0021,
// ADR-0042). Two readings: `mentionsPrCreate` finds the words anywhere, so
// nothing slips past; `isPrCreate` reads the command's own text (heredoc
// bodies, quoted strings and comments blanked; `sh -c` / `eval` strings and
// `$(…)` inside quotes read again) and decides whether it plainly runs it.
// The hook records a review only for the second; a best effort, not a shell
// parser, so whatever it can't read is refused, never let through.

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

// `gh pr new` is gh's alias for `gh pr create`.
const PR_CREATE = new RegExp(
  `${START}${PREFIX}(?:\\S*/)?gh\\s+pr\\s+(?:create|new)\\b`,
);
const MENTIONS_PR_CREATE = /\bgh\s+pr\s+(?:create|new)\b/;
const CHANGES_DIRECTORY = new RegExp(`${START}${PREFIX}(?:cd|pushd|popd)\\b`);

// Git commands that move HEAD.
const MOVES_HEAD = new RegExp(
  `${START}${PREFIX}(?:\\S*/)?git\\s+(?:-[Cc]\\s+\\S+\\s+)*(?:commit|merge|revert|cherry-pick|rebase|pull|am)\\b`,
);

/** Whether the words `gh pr create` (or `gh pr new`) appear anywhere in the command. */
export function mentionsPrCreate(command: string): boolean {
  return MENTIONS_PR_CREATE.test(command.replaceAll("\\\n", " "));
}

/** Whether the command plainly runs `gh pr create` (or `gh pr new`). */
export function isPrCreate(command: string): boolean {
  return commandTexts(command).some((text) => PR_CREATE.test(text));
}

/** Whether the command runs a git command that moves HEAD. */
export function movesHead(command: string): boolean {
  return commandTexts(command).some((text) => MOVES_HEAD.test(text));
}

/** Whether the command changes directory (`cd`, `pushd`, `popd`). */
export function changesDirectory(command: string): boolean {
  return commandTexts(command).some((text) => CHANGES_DIRECTORY.test(text));
}
