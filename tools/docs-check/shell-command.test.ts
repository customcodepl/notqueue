import { describe, expect, it } from "vitest";

import {
  changesDirectory,
  commandTexts,
  isPlainPrCreate,
  mentionsPrCreate,
  movesHead,
} from "./shell-command";

describe("mentionsPrCreate", () => {
  it.each([
    "gh pr create",
    "echo gh pr create",
    "gh pr \\\n  create",
    "gh pr new",
    "gh -R owner/repo pr create --fill",
    "gh pr --repo owner/repo create",
    "gh -R pr-team/notqueue pr create --fill",
    "gh pr --repo createx/r create",
    '"gh" pr create',
    "gh pr 'create'",
    "git commit -m 'run gh pr create'",
    "if git push; then gh pr create; fi",
    "/opt/homebrew/bin/gh pr create",
  ])("finds %j", (command) => {
    expect(mentionsPrCreate(command)).toBe(true);
  });

  it.each([
    "gh pr view",
    "gh pr list --search new",
    "gh pr comment 3 --body 'create it new'",
    "rg createRoute .github/ src/problems.ts",
    "ghpr create",
    "my-gh pr create",
  ])("ignores %j", (command) => {
    expect(mentionsPrCreate(command)).toBe(false);
  });
});

describe("isPlainPrCreate", () => {
  it.each([
    "gh pr create --title x",
    "  gh pr create",
    "gh pr new --fill",
    "git push && gh pr create --title x",
    "git push -u origin HEAD; gh pr create",
    "GH_REPO=o/r gh pr create",
    "env GH_REPO=o/r gh pr create",
    "command gh pr create",
    "time gh pr create",
    "/opt/homebrew/bin/gh pr create",
    "gh -R owner/repo pr create --fill",
    "gh pr --repo owner/repo create",
    "gh  pr  create",
    "gh pr create --fill 2>&1",
    "gh pr create --fill &> pr.log",
    "gh -R pr-team/notqueue pr create --fill",
    'gh pr create --title "it\'s done" --body "$(cat body.md)"',
    'gh pr create --body "$(cd docs && cat body.md)"',
  ])("accepts %j", (command) => {
    expect(isPlainPrCreate(command)).toBe(true);
  });

  it.each([
    "echo gh pr create",
    "git commit -m 'gh pr create'",
    "git commit -am x && gh pr create",
    "if git push; then gh pr create --fill; fi",
    "if ! git diff --quiet; then git commit -am wip; fi; gh pr create --fill",
    "git --no-pager pull && gh pr create",
    "{ gh pr create; }",
    "! gh pr create",
    "timeout 60 gh pr create",
    "cd ../wt && gh pr create",
    "{ cd ../wt; }; gh pr create",
    "(cd repo && gh pr create)",
    "bash -c 'gh pr create'",
    "eval 'gh pr create'",
    "echo $(gh pr create)",
    "gh pr create --body $(git log -1)",
    // A commit in a quoted substitution runs before gh does.
    'gh pr create --fill --title "$(git commit -qam fix >/dev/null; echo T)"',
    // Pipes are refused, even a harmless one.
    "git push -u origin HEAD 2>&1 | tail -3 && gh pr create --fill",
    "cat <<'EOF' > body.md\ntext\nEOF\ngh pr create --body-file body.md",
    "git commit -F - <<'EOF'\nfix: x\n\ngh pr create\nEOF",
    "# gh pr create\ngit status",
    "gh pr view 12",
    // Only one line with spaces, which the ask rules surely match.
    "git push\ngh pr create",
    "gh  pr\tcreate",
    "gh\vpr create",
    "gh pr create",
    "gh pr \\\n  create --title x",
    "gh pr create --title x \\\n  --fill",
    "gh pr create --title \"it's done\" --body \"$(cat <<'EOF'\nIt doesn't (yet\nEOF\n)\"",
  ])("refuses %j", (command) => {
    expect(isPlainPrCreate(command)).toBe(false);
  });
});

describe("movesHead and changesDirectory (for the message)", () => {
  it.each([
    "git commit -qam x && gh pr create",
    "git -C repo merge main; gh pr create",
    "GIT_EDITOR=true git rebase --continue",
  ])("movesHead finds %j", (command) => {
    expect(movesHead(command)).toBe(true);
  });

  it.each(["cd x && gh pr create", "(pushd x; gh pr create)"])(
    "changesDirectory finds %j",
    (command) => {
      expect(changesDirectory(command)).toBe(true);
    },
  );

  it.each(["gh pr create --body 'cd x, then git commit'", "echo abcd"])(
    "neither finds %j",
    (command) => {
      expect(movesHead(command)).toBe(false);
      expect(changesDirectory(command)).toBe(false);
    },
  );
});

describe("commandTexts", () => {
  it("blanks heredoc bodies and quoted strings, and keeps what follows", () => {
    const [text] = commandTexts(
      "cat <<'EOF' >f\nsecret line\nEOF\necho 'a' \"b\" done",
    );
    expect(text).toBe("cat <<'' >f\necho '' \"\" done");
  });

  it.each([
    ["a quoted delimiter with a dash", "cat <<'END-MSG'\nit's\nEND-MSG\nls"],
    ["a bare delimiter with a dash", "cat <<END-MSG\nit's\nEND-MSG\nls"],
    ["an escaped delimiter", "cat <<\\EOF\nit's\nEOF\nls"],
    ["a tab-stripped body", "cat <<-EOF\n\tit's\n\tEOF\nls"],
  ])("blanks a heredoc with %s", (_, command) => {
    expect(commandTexts(command)[0]).toBe("cat <<''\nls");
  });

  it("reads a sh -c string as a command, but no deeper than three levels", () => {
    expect(commandTexts("sh -c 'echo x'")).toEqual(["sh -c ''", "echo x"]);
    const deep = 'sh -c \'sh -c "sh -c \\"sh -c x\\""\'';
    expect(commandTexts(deep).length).toBeLessThanOrEqual(4);
  });
});
