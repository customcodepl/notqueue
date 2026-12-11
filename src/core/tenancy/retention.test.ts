import { describe, expect, it } from "vitest";

import { DEFAULT_RETENTION_DAYS, isRetentionDays } from "./retention";

describe("isRetentionDays", () => {
  it.each([1, 30, 365])("accepts %i", (days) => {
    expect(isRetentionDays(days)).toBe(true);
  });

  it.each([0, 366, -1, 1.5, Number.NaN, "30", null])("refuses %s", (days) => {
    expect(isRetentionDays(days)).toBe(false);
  });

  it("has a default of 30 days, within the range", () => {
    expect(DEFAULT_RETENTION_DAYS).toBe(30);
    expect(isRetentionDays(DEFAULT_RETENTION_DAYS)).toBe(true);
  });
});
