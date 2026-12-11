import { describe, expect, it, vi } from "vitest";

import { parseUserId } from "@/core/auth/identity";

import { NotAPlatformAdminError } from "./errors";
import { requirePlatformAdmin } from "./require-platform-admin";

const userId = parseUserId("6f1d0c1e-1c7e-4a43-9b5e-0d6f7d6c1a01");

describe("requirePlatformAdmin", () => {
  it("lets a platform admin through", async () => {
    const isPlatformAdmin = vi.fn(() => Promise.resolve(true));
    await requirePlatformAdmin({ kind: "operator", userId }, isPlatformAdmin);
    expect(isPlatformAdmin).toHaveBeenCalledWith(userId);
  });

  it("refuses an operator actor who isn't a platform admin", async () => {
    await expect(
      requirePlatformAdmin({ kind: "operator", userId }, () =>
        Promise.resolve(false),
      ),
    ).rejects.toThrow(NotAPlatformAdminError);
  });

  it("doesn't check a system job", async () => {
    const isPlatformAdmin = vi.fn(() => Promise.resolve(false));
    await requirePlatformAdmin(
      { kind: "system", job: "retention-sweep" },
      isPlatformAdmin,
    );
    expect(isPlatformAdmin).not.toHaveBeenCalled();
  });
});
