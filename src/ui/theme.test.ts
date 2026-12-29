import { describe, expect, it } from "vitest";

import { parseTheme } from "./theme";

describe("parseTheme", () => {
  it("accepts light and dark", () => {
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("dark")).toBe("dark");
  });

  it.each([undefined, "", "system", "Dark", "dark ", "auto"])(
    "follows the system for %j",
    (value) => {
      expect(parseTheme(value)).toBeUndefined();
    },
  );
});
