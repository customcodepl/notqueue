import { describe, expect, it } from "vitest";

import {
  changesDirectory,
  commandTexts,
  isPrCreate,
  mentionsPrCreate,
  movesHead,
} from "./shell-command";

describe("isPrCreate", () => {
  it.each([
    "gh pr create --title x",
    "  gh pr create",
    "git push && gh pr create --title x",
    "git push; gh pr create",
    "git push\ngh pr create",
    "GH_REPO=o/r gh pr create",
    "GH_REPO=o/r GH_PROMPT_DISABLED=1 gh pr create",
    "env GH_REPO=o/r gh pr create",
    "env -i PATH=/bin gh pr create",
    "command gh pr create",
    "time gh pr create",
    "nohup gh pr create",
    "/opt/homebrew/bin/gh pr create",
    "gh  pr\tcreate",
    "gh pr \\\n  create --title x",
    "(cd repo && gh pr create)",
    "echo $(gh pr create)",
    "bash -c 'gh pr create --title x'",
    'sh -lc "git push && gh pr create"',
    "eval 'gh pr create'",
    "git commit -m 'gh pr create' && gh pr create",
    "cat <<'EOF' > body.md\ntext\nEOF\ngh pr create --body-file body.md",
    'echo "url: $(gh pr create --title x)"',
  ])("finds %j", (command) => {
    expect(isPrCreate(command)).toBe(true);
  });

  it.each([
    "echo gh pr create",
    "git commit -m 'docs: run gh pr create later'",
    'git commit -m "x\ngh pr create"',
    "git commit -F - <<'EOF'\nfix: x\n\ngh pr create comes next\n&& gh pr create\nEOF",
    "cat <<-EOF\n\tgh pr create\n\tEOF",
    "python3 - <<'EOF'\ntext = 'run `gh pr create` later'\nEOF",
    "# gh pr create\ngit status",
    "gh pr view 12",
    "gh pr list --search 'gh pr create'",
    "grep -n 'gh pr create' file",
    // Quotes inside a substitution inside quotes: python only prints text.
    `run "$(python3 -c "import json; print({'command': 'GH_REPO=o/r gh pr create'})")"`,
  ])("ignores %j", (command) => {
    expect(isPrCreate(command)).toBe(false);
  });
});

describe("movesHead", () => {
  it.each([
    "git commit -qam x && gh pr create",
    "git -C repo merge main; gh pr create",
    "GIT_EDITOR=true git rebase --continue",
    "git -c core.editor=true commit --amend",
  ])("finds %j", (command) => {
    expect(movesHead(command)).toBe(true);
  });

  it.each([
    "git push && gh pr create",
    "gh pr create --body 'then git commit the fixes'",
    "cat <<'EOF'\ngit commit -m x\nEOF\ngh pr create",
  ])("ignores %j", (command) => {
    expect(movesHead(command)).toBe(false);
  });
});

describe("mentionsPrCreate", () => {
  it.each([
    "echo gh pr create",
    "gh pr \\\n  create",
    "gh pr new",
    "git commit -m 'run gh pr create'",
  ])("finds %j", (command) => {
    expect(mentionsPrCreate(command)).toBe(true);
  });

  it.each([
    "gh pr view",
    "rg createRoute .github/ src/problems.ts",
    "ghpr create",
  ])("ignores %j", (command) => {
    expect(mentionsPrCreate(command)).toBe(false);
  });
});

describe("changesDirectory", () => {
  it.each(["cd x && gh pr create", "(pushd x; gh pr create)"])(
    "finds %j",
    (command) => {
      expect(changesDirectory(command)).toBe(true);
    },
  );

  it.each(["gh pr create --body 'cd x first'", "echo abcd"])(
    "ignores %j",
    (command) => {
      expect(changesDirectory(command)).toBe(false);
    },
  );
});

describe("commandTexts", () => {
  it("blanks heredocs whose delimiter has a dash or a backslash", () => {
    expect(
      commandTexts(
        "cat <<'END-MSgh pr create'\nit's\nEND-MSgh pr create\ngh pr create",
      )[0],
    ).toBe("cat <<''\ngh pr create");
    expect(commandTexts("cat <<\\EOF\nit's\nEOF\nls")[0]).toBe("cat <<''\nls");
  });

  it("blanks heredoc bodies and quoted strings, and keeps what follows", () => {
    const [text] = commandTexts(
      "cat <<'EOF' >f\nsecret line\nEOF\necho 'a' \"b\" done",
    );
    expect(text).toBe("cat <<'' >f\necho '' \"\" done");
  });

  it("reads a sh -c string as a command, but no deeper than three levels", () => {
    expect(commandTexts("sh -c 'echo x'")).toEqual(["sh -c ''", "echo x"]);
    const deep = 'sh -c \'sh -c "sh -c \\"sh -c x\\""\'';
    expect(commandTexts(deep).length).toBeLessThanOrEqual(4);
  });
});
