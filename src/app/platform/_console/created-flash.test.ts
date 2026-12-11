import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearCreatedFlash,
  readCreatedFlash,
  saveCreatedFlash,
} from "./created-flash";

const orgId = "0b5e6f4e-1c1a-4f5e-9d7e-2a8c3b4d5e6f";

describe("created flash", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
        removeItem: (key: string) => store.delete(key),
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("shows the address on the created organization's page only", () => {
    saveCreatedFlash({ orgId, email: "ola@example.com" });
    expect(readCreatedFlash(orgId)).toBe("ola@example.com");
    expect(readCreatedFlash("another")).toBeNull();
    clearCreatedFlash();
    expect(readCreatedFlash(orgId)).toBeNull();
  });

  it("expires after a minute", () => {
    vi.useFakeTimers({ now: new Date("2026-12-11T10:00:00Z") });
    saveCreatedFlash({ orgId, email: "ola@example.com" });
    vi.setSystemTime(new Date("2026-12-11T10:01:00Z"));
    expect(readCreatedFlash(orgId)).toBeNull();
  });

  it("ignores garbage", () => {
    window.sessionStorage.setItem("nq_operator_created", "{not json");
    expect(readCreatedFlash(orgId)).toBeNull();
  });
});
