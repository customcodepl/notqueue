import { describe, expect, it, vi } from "vitest";

import type {
  AuthProvider,
  AuthSession,
} from "@/application/ports/auth-provider";
import type { UserUnitOfWork } from "@/application/ports/user-unit-of-work";
import { parseUserId } from "@/core/auth/identity";

import { changePassword } from "./change-password";
import {
  completeEmailLink,
  sendPasswordReset,
  sendSignInLink,
} from "./email-links";

const session: AuthSession = {
  accessToken: "at",
  refreshToken: "rt",
  expiresAt: new Date("2026-12-01T11:00:00Z"),
  identity: {
    userId: parseUserId("44444444-4444-4444-8444-444444444444"),
    email: "ola@example.com",
    sessionId: "s1",
  },
};

function users() {
  const ensure = vi.fn(() =>
    Promise.resolve({
      userId: session.identity.userId,
      displayName: null,
      locale: null,
    }),
  );
  const unitOfWork: UserUnitOfWork = {
    run: vi.fn((userId, fn) =>
      fn({
        userId,
        profiles: { get: vi.fn(), ensure },
        memberships: { listMine: vi.fn() },
        isPlatformAdmin: vi.fn(() => Promise.resolve(false)),
      }),
    ),
  };
  return { unitOfWork, ensure };
}

const request = {
  email: " Ola@Example.com ",
  locale: "en" as const,
  callbackUrl: "https://app.test/api/v1/auth/callback",
};

describe("sendSignInLink and sendPasswordReset", () => {
  it("normalize the address and pass the callback as redirect", async () => {
    const send = vi.fn(() => Promise.resolve({ ok: true as const }));
    const provider = {
      sendSignInLink: send,
      sendPasswordReset: send,
    } as unknown as AuthProvider;
    await sendSignInLink({ provider })(request);
    await sendPasswordReset({ provider })(request);
    for (const call of send.mock.calls as unknown as [unknown][]) {
      expect(call[0]).toEqual({
        email: "ola@example.com",
        locale: "en",
        redirectTo: request.callbackUrl,
      });
    }
  });
});

describe("completeEmailLink", () => {
  it("creates the profile on success", async () => {
    const { unitOfWork, ensure } = users();
    const provider = {
      completeEmailLink: vi.fn(() =>
        Promise.resolve({ ok: true as const, session }),
      ),
    } as unknown as AuthProvider;
    expect(
      await completeEmailLink({ provider, users: unitOfWork })(
        "h",
        "magiclink",
      ),
    ).toEqual({
      ok: true,
      session,
    });
    expect(ensure).toHaveBeenCalledOnce();
  });

  it("touches no profile for a dead link", async () => {
    const { unitOfWork } = users();
    const provider = {
      completeEmailLink: vi.fn(() =>
        Promise.resolve({
          ok: false as const,
          reason: "link_invalid" as const,
        }),
      ),
    } as unknown as AuthProvider;
    await completeEmailLink({ provider, users: unitOfWork })("h", "recovery");
    expect(unitOfWork.run).not.toHaveBeenCalled();
  });
});

describe("changePassword", () => {
  it("rejects a password our policy refuses without calling the provider", async () => {
    const updatePassword = vi.fn();
    const result = await changePassword({
      provider: { updatePassword } as unknown as AuthProvider,
    })("at", "short1");
    expect(result).toEqual({
      ok: false,
      reason: "weak_password",
      problem: "too_short",
    });
    expect(updatePassword).not.toHaveBeenCalled();
  });

  it("passes an acceptable password to the provider", async () => {
    const updatePassword = vi.fn(() => Promise.resolve({ ok: true as const }));
    const result = await changePassword({
      provider: { updatePassword } as unknown as AuthProvider,
    })("at", "kolejka-2026");
    expect(result).toEqual({ ok: true });
    expect(updatePassword).toHaveBeenCalledWith("at", "kolejka-2026");
  });
});
