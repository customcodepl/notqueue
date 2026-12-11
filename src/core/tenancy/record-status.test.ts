import { describe, expect, it } from "vitest";

import { isRecordStatus, statusChange } from "./record-status";

describe("statusChange", () => {
  it("suspends an active record and reactivates a suspended one", () => {
    expect(statusChange("active", "suspended")).toBe("suspended");
    expect(statusChange("suspended", "active")).toBe("reactivated");
  });

  it("changes nothing when the status stays", () => {
    expect(statusChange("active", "active")).toBeNull();
    expect(statusChange("suspended", "suspended")).toBeNull();
  });
});

describe("isRecordStatus", () => {
  it("accepts the two statuses only", () => {
    expect(isRecordStatus("active")).toBe(true);
    expect(isRecordStatus("suspended")).toBe(true);
    expect(isRecordStatus("deleted")).toBe(false);
    expect(isRecordStatus(undefined)).toBe(false);
  });
});
