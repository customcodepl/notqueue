import { describe, expect, it } from "vitest";

import { isTimeZone, timeZones } from "./time-zone";

describe("isTimeZone", () => {
  it.each([
    "Europe/Warsaw",
    "America/New_York",
    "Asia/Kolkata",
    "Europe/Kyiv",
    "UTC",
  ])("accepts %s", (zone) => {
    expect(isTimeZone(zone)).toBe(true);
  });

  it.each([
    "+01:00",
    "GMT+1",
    "Etc/GMT-1",
    "CET",
    "Europe/Nowhere",
    "europe/warsaw",
    "",
    42,
  ])("refuses %s", (zone) => {
    expect(isTimeZone(zone)).toBe(false);
  });

  it("lists the accepted zones sorted, Europe/Warsaw included", () => {
    const zones = timeZones();
    expect(zones).toContain("Europe/Warsaw");
    expect([...zones].sort()).toEqual(zones);
  });
});
