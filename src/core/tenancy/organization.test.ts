import { describe, expect, it } from "vitest";

import { checkName, MAX_NAME_LENGTH } from "./organization";

describe("checkName", () => {
  it("trims the name", () => {
    expect(checkName("  Bistro sp. z o.o. ")).toEqual({
      ok: true,
      name: "Bistro sp. z o.o.",
    });
  });

  it("refuses a blank name", () => {
    expect(checkName("   ")).toEqual({ ok: false, problem: "blank" });
  });

  it("counts characters, not UTF-16 units, up to the limit", () => {
    expect(checkName("ż".repeat(MAX_NAME_LENGTH)).ok).toBe(true);
    expect(checkName("😀".repeat(MAX_NAME_LENGTH)).ok).toBe(true);
    expect(checkName("a".repeat(MAX_NAME_LENGTH + 1))).toEqual({
      ok: false,
      problem: "too_long",
    });
  });
});
