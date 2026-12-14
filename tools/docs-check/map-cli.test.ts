import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

// The hook end to end: `map-cli.ts --hook` as Claude Code runs it, on a
// throwaway repository (ADR-0021, ADR-0042).

const ROOT = path.resolve(import.meta.dirname, "../..");
const TSX = path.join(ROOT, "node_modules/.bin/tsx");
const CLI = path.join(ROOT, "tools/docs-check/map-cli.ts");

// Git sees only the throwaway repository: no GIT_DIR or GIT_INDEX_FILE from
// a caller (a git hook), and no global or system config (hooks, templates).
const env = { ...process.env };
for (const key of Object.keys(env)) {
  if (key.startsWith("GIT_")) delete env[key];
}
env.GIT_CONFIG_GLOBAL = "/dev/null";
env.GIT_CONFIG_NOSYSTEM = "1";

let repo: string;
const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: repo, env, encoding: "utf8" }).trim();

function hook(command: string, cwd: string): string {
  return execFileSync(TSX, [CLI, "--hook"], {
    cwd: ROOT,
    env,
    input: JSON.stringify({ cwd, tool_input: { command } }),
    encoding: "utf8",
  });
}

function decision(output: string): string | undefined {
  if (!output.trim()) return undefined;
  return (
    JSON.parse(output) as {
      hookSpecificOutput: { permissionDecisionReason: string };
    }
  ).hookSpecificOutput.permissionDecisionReason;
}

const stamp = () => {
  try {
    return readFileSync(path.join(repo, ".git/docs-review"), "utf8").trim();
  } catch {
    return undefined;
  }
};

beforeAll(() => {
  repo = mkdtempSync(path.join(tmpdir(), "docs-hook-"));
  git("init", "-q");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "Test");
  git("config", "commit.gpgsign", "false");
  mkdirSync(path.join(repo, "docs"));
  mkdirSync(path.join(repo, "src/sub"), { recursive: true });
  copyFileSync(
    path.join(ROOT, "docs/doc-map.json"),
    path.join(repo, "docs/doc-map.json"),
  );
  writeFileSync(path.join(repo, "src/sub/code.ts"), "export {};\n");
  git("add", ".");
  git("commit", "-qm", "init");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
});

afterAll(() => {
  rmSync(repo, { recursive: true, force: true });
});

describe("the gh pr create hook", { timeout: 30_000 }, () => {
  it("runs from a subdirectory at the repository's root, then lets the retry through", () => {
    const first = decision(
      hook("gh pr create --fill", path.join(repo, "src/sub")),
    );
    expect(first).toContain("run the docs-reviewer agent");
    expect(stamp()).toBe(git("rev-parse", "HEAD"));

    expect(decision(hook("gh pr create --fill", repo))).toBeUndefined();
  });

  it("asks again after a code file is renamed to Markdown", () => {
    git("mv", "src/sub/code.ts", "src/sub/code.md");
    git("commit", "-qm", "rename");
    expect(decision(hook("gh pr create", repo))).toContain(
      "run the docs-reviewer agent",
    );
  });

  it("refuses a mention without recording a review", () => {
    git("commit", "-q", "--allow-empty", "-m", "next");
    const before = stamp();
    expect(decision(hook("git commit -m 'then gh pr create'", repo))).toContain(
      "Nothing was recorded",
    );
    expect(stamp()).toBe(before);
  });

  it("fails closed for gh pr create and leaves other commands alone", () => {
    const outside = mkdtempSync(path.join(tmpdir(), "not-a-repo-"));
    try {
      expect(decision(hook("gh pr create", outside))).toContain(
        "the hook that checks them failed",
      );
      expect(decision(hook("ls", outside))).toBeUndefined();
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });
});
