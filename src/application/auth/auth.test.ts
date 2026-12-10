import { describe, expect, it, vi } from "vitest";

import type {
  AuthProvider,
  AuthSession,
} from "@/application/ports/auth-provider";
import type {
  ProfileRepository,
  UserUnitOfWork,
} from "@/application/ports/user-unit-of-work";
import { parseUserId, type Profile } from "@/core/auth/identity";

import { getMe } from "./get-me";
import { normalizeEmail } from "@/core/auth/email";

import { signInWithPassword } from "./sign-in";
import { signOut } from "./sign-out";

const identity = {
  userId: parseUserId("33333333-3333-4333-8333-333333333333"),
  email: "ola@example.com",
  sessionId: "s1",
};
const session: AuthSession = {
  accessToken: "at",
  refreshToken: "rt",
  expiresAt: new Date("2026-12-01T11:00:00Z"),
  identity,
};
const profile: Profile = {
  userId: identity.userId,
  displayName: null,
  locale: null,
};

function fakeUsers() {
  const profiles: ProfileRepository = {
    get: vi.fn(() => Promise.resolve(profile)),
    ensure: vi.fn(() => Promise.resolve(profile)),
  };
  const isPlatformAdmin = vi.fn(() => Promise.resolve(false));
  const users: UserUnitOfWork = {
    run: vi.fn((userId, fn) =>
      fn({
        userId,
        profiles,
        memberships: { listMine: vi.fn() },
        isPlatformAdmin,
      }),
    ),
  };
  return { users, profiles, isPlatformAdmin };
}

function provider(overrides: Partial<AuthProvider>): AuthProvider {
  return overrides as AuthProvider;
}

describe("signInWithPassword", () => {
  it("normalizes the address and creates the profile on success", async () => {
    const signIn = vi.fn(() => Promise.resolve({ ok: true as const, session }));
    const { users, profiles } = fakeUsers();
    const result = await signInWithPassword({
      provider: provider({ signInWithPassword: signIn }),
      users,
    })("  Ola@Example.COM ", "pass");
    expect(result).toEqual({ ok: true, session });
    expect(signIn).toHaveBeenCalledWith("ola@example.com", "pass");
    expect(users.run).toHaveBeenCalledWith(
      identity.userId,
      expect.any(Function),
    );
    expect(profiles.ensure).toHaveBeenCalledOnce();
  });

  it("touches no profile when sign-in fails", async () => {
    const { users } = fakeUsers();
    const result = await signInWithPassword({
      provider: provider({
        signInWithPassword: () =>
          Promise.resolve({ ok: false, reason: "invalid_credentials" }),
      }),
      users,
    })("a@b.c", "x");
    expect(result).toEqual({ ok: false, reason: "invalid_credentials" });
    expect(users.run).not.toHaveBeenCalled();
  });

  it("normalizeEmail trims and lowercases", () => {
    expect(normalizeEmail(" A@B.Pl ")).toBe("a@b.pl");
  });
});

describe("signOut", () => {
  it("revokes the session behind the token, and does nothing without one", async () => {
    const revoke = vi.fn(() => Promise.resolve());
    const run = signOut({ provider: provider({ signOut: revoke }) });
    await run("at");
    await run(null);
    expect(revoke).toHaveBeenCalledOnce();
    expect(revoke).toHaveBeenCalledWith("at");
  });
});

describe("getMe", () => {
  it("returns the identity with its (ensured) profile", async () => {
    const { users, profiles } = fakeUsers();
    expect(await getMe({ users })(identity)).toEqual({
      identity,
      profile,
      isOperator: false,
    });
    expect(profiles.ensure).toHaveBeenCalledOnce();
    expect(users.run).toHaveBeenCalledOnce();
  });

  it("says whether the user is an operator", async () => {
    const { users, isPlatformAdmin } = fakeUsers();
    isPlatformAdmin.mockResolvedValue(true);
    expect((await getMe({ users })(identity)).isOperator).toBe(true);
  });
});
