import { describe, expect, it } from "vitest";

import type { PlatformAuditRecord } from "@/core/audit/audit-entry";

import {
  auditedPlatformWork,
  UnauditedPlatformWorkError,
} from "./audited-platform-work";

function fakeLog() {
  const records: PlatformAuditRecord[] = [];
  return {
    records,
    log: {
      async record(record: PlatformAuditRecord) {
        records.push(record);
      },
    },
  };
}

const listed: PlatformAuditRecord = {
  orgId: null,
  action: "platform.organizations.listed",
  target: { type: "organization" },
};

describe("auditedPlatformWork", () => {
  it("passes the records through and returns the work's result", async () => {
    const { records, log } = fakeLog();
    const result = await auditedPlatformWork(log, async (audit) => {
      await audit.record(listed);
      return 42;
    });
    expect(result).toBe(42);
    expect(records).toEqual([listed]);
  });

  it("throws when the work recorded nothing", async () => {
    const { log } = fakeLog();
    await expect(auditedPlatformWork(log, async () => 42)).rejects.toThrow(
      UnauditedPlatformWorkError,
    );
  });

  it("doesn't count a record that failed", async () => {
    const failing = {
      async record() {
        throw new TypeError("bad record");
      },
    };
    await expect(
      auditedPlatformWork(failing, async (audit) => {
        await audit.record(listed).catch(() => undefined);
      }),
    ).rejects.toThrow(UnauditedPlatformWorkError);
  });

  it("lets the work's own error through", async () => {
    const { log } = fakeLog();
    await expect(
      auditedPlatformWork(log, async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
  });
});
