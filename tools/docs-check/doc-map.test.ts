import { describe, expect, it } from "vitest";

import {
  checkDocMap,
  docReview,
  formatDocReview,
  requiredDocs,
} from "./doc-map";
import { prHookDecision } from "./pr-hook";
import { memoryRepo } from "./repo";

const map = {
  "src/infra/**": ["src/infra/README.md"],
  ".github/workflows/**": ["README.md", "CLAUDE.md"],
};

describe("requiredDocs", () => {
  it("maps changed code to docs and ignores tests, docs and the lockfile", () => {
    const required = requiredDocs(
      [
        "src/infra/db/client.ts",
        "src/infra/db/client.test.ts",
        "src/infra/db/outbox.int.test.ts",
        "src/infra/README.md",
        "pnpm-lock.yaml",
        "src/core/time/clock.ts",
      ],
      map,
    );
    expect([...required]).toEqual([
      ["src/infra/README.md", ["src/infra/db/client.ts"]],
    ]);
  });
});

describe("docReview", () => {
  it("lists every file per doc and whether the doc changed", () => {
    const items = docReview(
      [
        "src/infra/db/client.ts",
        "src/infra/db/outbox.ts",
        "src/infra/README.md",
        ".github/workflows/ci.yml",
      ],
      map,
    );
    expect(formatDocReview(items)).toEqual([
      "src/infra/README.md (changed in this branch): src/infra/db/client.ts, src/infra/db/outbox.ts",
      "README.md (not changed in this branch): .github/workflows/ci.yml",
      "CLAUDE.md (not changed in this branch): .github/workflows/ci.yml",
    ]);
  });
});

describe("prHookDecision", () => {
  const review = docReview(["src/infra/db/client.ts"], map);
  const base = {
    head: "abc",
    stamp: undefined,
    changedSinceStamp: undefined,
    review,
  };

  it("ignores commands that don't mention gh pr create", () => {
    for (const command of ["git commit -m 'gh pr'", "gh pr view 12", "ls"]) {
      expect(prHookDecision({ ...base, command })).toEqual({
        action: "ignore",
      });
    }
  });

  it("refuses, without a stamp, a mention it can't read as the command", () => {
    for (const command of [
      "python3 - <<'EOF'\ntext = 'run `gh pr create` later'\nEOF",
      "echo gh pr create",
      // A heredoc in a substitution whose body has an apostrophe.
      "git commit -m \"$(cat <<'EOF'\nfix: x\n\nIt doesn't\nEOF\n)\" && git push && gh pr create --fill",
      "if git push; then gh pr create --fill; fi",
      "{ gh pr create; }",
      "timeout 60 gh pr create",
    ]) {
      const decision = prHookDecision({ ...base, command });
      expect(decision).toMatchObject({ action: "deny" });
      expect(decision).not.toHaveProperty("stamp");
      expect(decision.action === "deny" && decision.reason).toContain(
        "Nothing was recorded",
      );
    }
  });

  it("refuses, without a stamp, gh pr create after a change of directory", () => {
    for (const command of [
      "cd ../notqueue-wt && gh pr create",
      "(cd repo && gh pr create)",
    ]) {
      const decision = prHookDecision({ ...base, command });
      expect(decision).toMatchObject({ action: "deny" });
      expect(decision).not.toHaveProperty("stamp");
      expect(decision.action === "deny" && decision.reason).toContain(
        "changes directory",
      );
    }
  });

  it("tells a commit that only mentions it to pass its message as a file", () => {
    const decision = prHookDecision({
      ...base,
      command: "git commit -F - <<'EOF'\nfix: x\n\nthen gh pr create\nEOF",
    });
    expect(decision).not.toHaveProperty("stamp");
    const reason = decision.action === "deny" ? decision.reason : "";
    expect(reason).toContain("put that text in a file");
    expect(reason).not.toContain("changes HEAD");
  });

  it("refuses, without a stamp, gh pr create over several lines or with a tab", () => {
    for (const command of [
      "git push\ngh pr create",
      "gh pr create --title x \\\n  --fill",
      "gh\tpr create",
    ]) {
      const decision = prHookDecision({ ...base, command });
      expect(decision).toMatchObject({ action: "deny" });
      expect(decision).not.toHaveProperty("stamp");
      expect(decision.action === "deny" && decision.reason).toContain(
        "--body-file",
      );
    }
  });

  it("treats gh pr new, gh's alias, as gh pr create", () => {
    expect(
      prHookDecision({ ...base, command: "gh pr new --fill" }),
    ).toMatchObject({ action: "deny", stamp: "abc" });
  });

  it("denies the first attempt per HEAD, asks for both reviewers and lists the map as a hint", () => {
    const decision = prHookDecision({
      ...base,
      command: "git push && gh pr create --title x",
    });
    expect(decision).toMatchObject({ action: "deny", stamp: "abc" });
    const reason = decision.action === "deny" ? decision.reason : "";
    expect(reason).toContain("run the docs-reviewer agent");
    expect(reason).toContain("the code-reviewer agent");
    expect(reason).toContain('"Code review" section');
    expect(reason).toContain(
      "- src/infra/README.md (not changed in this branch): src/infra/db/client.ts",
    );
  });

  it("allows the retry for the same HEAD and asks again after a new commit", () => {
    expect(
      prHookDecision({ ...base, stamp: "abc", command: "gh pr create" }),
    ).toEqual({ action: "allow" });
    expect(
      prHookDecision({ ...base, stamp: "old", command: "gh pr create" }),
    ).toMatchObject({ action: "deny", stamp: "abc" });
  });

  it("denies gh pr create chained after a commit, without a stamp", () => {
    for (const command of [
      "git commit -qam 'docs: x' && git push && gh pr create --title x",
      "git -C repo merge main; gh pr create",
      "git revert --no-commit HEAD && git commit -m x\ngh pr create",
    ]) {
      const decision = prHookDecision({ ...base, review: [], command });
      expect(decision).toMatchObject({ action: "deny" });
      expect(decision).not.toHaveProperty("stamp");
      expect(decision.action === "deny" && decision.reason).toContain(
        "Commit and push first",
      );
    }
  });

  it("asks for the reviewers even when no mapped code changed", () => {
    const decision = prHookDecision({
      ...base,
      review: [],
      command: "gh pr create",
    });
    expect(decision).toMatchObject({ action: "deny", stamp: "abc" });
    expect(decision.action === "deny" && decision.reason).not.toContain(
      "a hint",
    );
  });

  it("lets the review's Markdown-only fixes through, but not code", () => {
    const after = (changedSinceStamp: string[] | undefined) =>
      prHookDecision({
        ...base,
        stamp: "old",
        changedSinceStamp,
        command: "gh pr create",
      });
    expect(after(["README.md", "docs/ROADMAP.md"])).toEqual({
      action: "allow",
      stamp: "abc",
    });
    expect(after(["README.md", "src/infra/db/client.ts"])).toMatchObject({
      action: "deny",
    });
    // Markdown under .claude/ is agent prompts: the code review must see it.
    expect(after([".claude/agents/code-reviewer.md"])).toMatchObject({
      action: "deny",
    });
    // The stamp isn't an ancestor of HEAD (another branch, a rebase).
    expect(after(undefined)).toMatchObject({ action: "deny" });
  });
});

describe("checkDocMap", () => {
  it("reports docs that don't exist and globs that match nothing", () => {
    const repo = memoryRepo({
      "docs/doc-map.json": JSON.stringify({
        "src/infra/**": ["src/infra/README.md", "docs/gone.md"],
        "src/old/**": ["README.md"],
      }),
      "src/infra/db/client.ts": "",
      "src/infra/README.md": "",
      "README.md": "",
    });
    expect(checkDocMap(repo).map((f) => f.message)).toEqual([
      "Doc docs/gone.md (mapped from src/infra/**) doesn't exist",
      "Glob src/old/** matches no file",
    ]);
  });
});
