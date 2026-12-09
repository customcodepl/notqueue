import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// The Drizzle migrator applies only migrations whose `when` is later than the
// last one applied. A migration from a parallel branch that keeps an older
// `when` after a rebase is skipped on every database that already has the
// newer one, without an error. These checks fail before it is merged.

interface JournalEntry {
  idx: number;
  when: number;
  tag: string;
}

const MIGRATIONS_DIR = join(import.meta.dirname, "migrations");

function journalProblems(
  entries: readonly JournalEntry[],
  sqlFiles: readonly string[],
): string[] {
  const problems: string[] = [];
  entries.forEach((entry, position) => {
    if (entry.idx !== position) {
      problems.push(`${entry.tag}: idx ${entry.idx}, expected ${position}`);
    }
    const prefix = String(position).padStart(4, "0");
    if (!entry.tag.startsWith(`${prefix}_`)) {
      problems.push(`${entry.tag}: tag should start with ${prefix}_`);
    }
    const previous = entries[position - 1];
    if (previous && entry.when <= previous.when) {
      problems.push(
        `${entry.tag}: "when" is not later than ${previous.tag}; ` +
          "regenerate the migration on top of main so it sorts last",
      );
    }
  });
  const tags = new Set(entries.map((entry) => entry.tag));
  for (const file of sqlFiles) {
    if (!tags.has(file.replace(/\.sql$/, ""))) {
      problems.push(`${file}: not in meta/_journal.json`);
    }
  }
  const files = new Set(sqlFiles);
  for (const tag of tags) {
    if (!files.has(`${tag}.sql`)) {
      problems.push(`${tag}: in the journal, but ${tag}.sql is missing`);
    }
  }
  return problems;
}

function entry(idx: number, when: number, name: string): JournalEntry {
  return { idx, when, tag: `${String(idx).padStart(4, "0")}_${name}` };
}

describe("migration journal", () => {
  it("lists every migration once, in order, with increasing timestamps", () => {
    const journal = JSON.parse(
      readFileSync(join(MIGRATIONS_DIR, "meta", "_journal.json"), "utf8"),
    ) as { entries: JournalEntry[] };
    const sqlFiles = readdirSync(MIGRATIONS_DIR).filter((file) =>
      file.endsWith(".sql"),
    );
    expect(journalProblems(journal.entries, sqlFiles)).toEqual([]);
  });

  it("accepts a well-formed journal", () => {
    expect(
      journalProblems(
        [entry(0, 100, "a"), entry(1, 200, "b")],
        ["0000_a.sql", "0001_b.sql"],
      ),
    ).toEqual([]);
  });

  it("flags a migration that is older than the one before it", () => {
    expect(
      journalProblems(
        [entry(0, 100, "a"), entry(1, 300, "b"), entry(2, 200, "c")],
        ["0000_a.sql", "0001_b.sql", "0002_c.sql"],
      ),
    ).toEqual([
      '0002_c: "when" is not later than 0001_b; regenerate the migration on top of main so it sorts last',
    ]);
  });

  it("flags a gap in idx or a tag that doesn't match it", () => {
    expect(
      journalProblems(
        [entry(0, 100, "a"), { idx: 2, when: 200, tag: "0002_b" }],
        ["0000_a.sql", "0002_b.sql"],
      ),
    ).toEqual([
      "0002_b: idx 2, expected 1",
      "0002_b: tag should start with 0001_",
    ]);
  });

  it("flags SQL files and journal entries without a counterpart", () => {
    expect(
      journalProblems(
        [entry(0, 100, "a"), entry(1, 200, "b")],
        ["0000_a.sql", "0001_other.sql"],
      ),
    ).toEqual([
      "0001_other.sql: not in meta/_journal.json",
      "0001_b: in the journal, but 0001_b.sql is missing",
    ]);
  });
});
