import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

// The browser never talks to Supabase (ADR-0029): no client chunk of the
// build that E2E serves may contain a Supabase package, URL or key.

const STATIC_DIR = join(process.cwd(), ".next", "static");

async function files(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((entry) => entry.isFile() && /\.(js|css|json)$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));
}

test("no browser chunk mentions Supabase", { tag: "@local" }, async () => {
  test.skip(
    test.info().project.name !== "desktop-chromium",
    "Reads the build from disk; once is enough.",
  );
  const chunks = await files(STATIC_DIR);
  expect(chunks.length).toBeGreaterThan(0);

  const offenders: string[] = [];
  for (const path of chunks) {
    const text = await readFile(path, "utf8");
    if (/supabase|sb_publishable_|:54321/i.test(text)) offenders.push(path);
  }
  expect(offenders).toEqual([]);
});
