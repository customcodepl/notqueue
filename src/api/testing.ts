import { vi } from "vitest";

import type {
  AccessTokenVerifier,
  AuthProvider,
} from "@/application/ports/auth-provider";
import { parseUserId, type AuthIdentity } from "@/core/auth/identity";
import { FakeClock } from "@/core/time/clock";

import type { ApiDeps } from "./app";

/** The identity behind `FAKE_VALID_TOKEN` in `fakeApiDeps`. */
export const FAKE_IDENTITY: AuthIdentity = {
  userId: parseUserId("11111111-1111-4111-8111-111111111111"),
  email: "staff@example.com",
  sessionId: "session-1",
};
export const FAKE_VALID_TOKEN = "valid-access-token";

/** Accepts only `FAKE_VALID_TOKEN`. */
export const fakeVerifier: AccessTokenVerifier = {
  verify: (token) =>
    Promise.resolve(token === FAKE_VALID_TOKEN ? FAKE_IDENTITY : null),
};

/** Every call fails the test unless a test overrides it. */
export function fakeAuthProvider(
  overrides: Partial<AuthProvider> = {},
): AuthProvider {
  const unexpected = (name: string) =>
    vi.fn(() => Promise.reject(new Error(`unexpected ${name}`)));
  return {
    signInWithPassword: unexpected("signInWithPassword"),
    sendSignInLink: unexpected("sendSignInLink"),
    sendPasswordReset: unexpected("sendPasswordReset"),
    completeEmailLink: unexpected("completeEmailLink"),
    refresh: unexpected("refresh"),
    signOut: unexpected("signOut"),
    updatePassword: unexpected("updatePassword"),
    ...overrides,
  };
}

/** Fakes for `createApi` in tests; override what a test needs. */
export function fakeApiDeps(overrides: Partial<ApiDeps> = {}) {
  return {
    reportError: vi.fn(),
    checkHealth: () =>
      Promise.resolve({ serverTime: new Date("2026-03-29T01:00:00Z") }),
    build: { version: "abc1234", region: "test" },
    clock: new FakeClock("2026-03-29T01:00:00Z"),
    auth: { verifier: fakeVerifier, provider: fakeAuthProvider() },
    signIn: vi.fn(() => Promise.reject(new Error("unexpected signIn"))),
    signOut: vi.fn(() => Promise.resolve()),
    getMe: vi.fn((identity: AuthIdentity) =>
      Promise.resolve({
        identity,
        profile: { userId: identity.userId, displayName: null, locale: null },
        isOperator: false,
      }),
    ),
    sendSignInLink: vi.fn(() => Promise.resolve({ ok: true as const })),
    sendPasswordReset: vi.fn(() => Promise.resolve({ ok: true as const })),
    completeEmailLink: vi.fn(() =>
      Promise.reject(new Error("unexpected completeEmailLink")),
    ),
    changePassword: vi.fn(() => Promise.resolve({ ok: true as const })),
    listMyMemberships: vi.fn(() => Promise.resolve([])),
    getOrganization: vi.fn(() =>
      Promise.reject(new Error("unexpected getOrganization")),
    ),
    getVenue: vi.fn(() => Promise.reject(new Error("unexpected getVenue"))),
    createInvitation: vi.fn(() =>
      Promise.reject(new Error("unexpected createInvitation")),
    ),
    listInvitations: vi.fn(() =>
      Promise.reject(new Error("unexpected listInvitations")),
    ),
    resendInvitation: vi.fn(() =>
      Promise.reject(new Error("unexpected resendInvitation")),
    ),
    revokeInvitation: vi.fn(() =>
      Promise.reject(new Error("unexpected revokeInvitation")),
    ),
    previewInvitation: vi.fn(() =>
      Promise.reject(new Error("unexpected previewInvitation")),
    ),
    acceptInvitation: vi.fn(() =>
      Promise.reject(new Error("unexpected acceptInvitation")),
    ),
    // Nobody is an operator unless a test says so.
    isOperator: vi.fn(() => Promise.resolve(false)),
    listOrganizations: vi.fn(() =>
      Promise.reject(new Error("unexpected listOrganizations")),
    ),
    createTenant: vi.fn(() =>
      Promise.reject(new Error("unexpected createTenant")),
    ),
    getOrganizationDetails: vi.fn(() =>
      Promise.reject(new Error("unexpected getOrganizationDetails")),
    ),
    updateOrganization: vi.fn(() =>
      Promise.reject(new Error("unexpected updateOrganization")),
    ),
    addVenue: vi.fn(() => Promise.reject(new Error("unexpected addVenue"))),
    setVenueStatus: vi.fn(() =>
      Promise.reject(new Error("unexpected setVenueStatus")),
    ),
    inviteOrganizationAdmin: vi.fn(() =>
      Promise.reject(new Error("unexpected inviteOrganizationAdmin")),
    ),
    resendOrganizationInvitation: vi.fn(() =>
      Promise.reject(new Error("unexpected resendOrganizationInvitation")),
    ),
    revokeOrganizationInvitation: vi.fn(() =>
      Promise.reject(new Error("unexpected revokeOrganizationInvitation")),
    ),
    ...overrides,
  } satisfies ApiDeps;
}
