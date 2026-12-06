import { randomUUID } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import { AuthUnavailableError } from "@/application/ports/auth-provider";

import { supabaseAuthProvider } from "./supabase-auth";

const CONFIG = {
  url: "https://project.supabase.co",
  publishableKey: "sb_publishable_x",
};
const LINK = {
  email: "a@b.c",
  locale: "pl" as const,
  redirectTo: "https://app.test/api/v1/auth/callback",
};

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status });
}

function provider(responses: (Response | Error)[]) {
  const fetchMock = vi.fn(async () => {
    const next = responses.shift();
    if (!next) throw new Error("no more responses");
    if (next instanceof Error) throw next;
    return next;
  });
  return {
    auth: supabaseAuthProvider(CONFIG, fetchMock as unknown as typeof fetch),
    fetchMock,
  };
}

function base64url(value: unknown) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

const userId = randomUUID();
const accessToken = `${base64url({ alg: "ES256" })}.${base64url({ sub: userId, session_id: "s1" })}.sig`;
const sessionBody = {
  access_token: accessToken,
  refresh_token: "rt",
  expires_at: 1_795_000_000,
  user: { id: userId, email: "a@b.c" },
};

describe("supabaseAuthProvider", () => {
  it("signs in with a password and maps the session", async () => {
    const { auth, fetchMock } = provider([jsonResponse(200, sessionBody)]);
    const result = await auth.signInWithPassword("a@b.c", "secret12345");
    expect(result).toEqual({
      ok: true,
      session: {
        accessToken,
        refreshToken: "rt",
        expiresAt: new Date(1_795_000_000_000),
        identity: { userId, email: "a@b.c", sessionId: "s1" },
      },
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(
      "https://project.supabase.co/auth/v1/token?grant_type=password",
    );
    expect((init.headers as Record<string, string>).apikey).toBe(
      "sb_publishable_x",
    );
  });

  it.each([
    [400, "invalid_credentials", "invalid_credentials"],
    [400, "email_not_confirmed", "email_not_confirmed"],
    [429, "over_request_rate_limit", "rate_limited"],
  ])("maps sign-in error %s %s", async (status, code, reason) => {
    const { auth } = provider([jsonResponse(status, { error_code: code })]);
    expect(await auth.signInWithPassword("a@b.c", "x")).toEqual({
      ok: false,
      reason,
    });
  });

  it("answers a link for an unknown address as sent", async () => {
    const { auth, fetchMock } = provider([
      jsonResponse(422, { error_code: "otp_disabled" }),
    ]);
    expect(await auth.sendSignInLink(LINK)).toEqual({ ok: true });
    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(url).toBe(
      `https://project.supabase.co/auth/v1/otp?redirect_to=${encodeURIComponent(LINK.redirectTo)}`,
    );
  });

  it("maps an expired link and a dead refresh token", async () => {
    const { auth } = provider([
      jsonResponse(403, { error_code: "otp_expired" }),
      jsonResponse(400, { error_code: "refresh_token_already_used" }),
    ]);
    expect(await auth.completeEmailLink("hash", "magiclink")).toEqual({
      ok: false,
      reason: "link_invalid",
    });
    expect(await auth.refresh("rt")).toEqual({
      ok: false,
      reason: "session_expired",
    });
  });

  it("treats a sign-out of a gone session as done", async () => {
    const { auth } = provider([
      jsonResponse(403, { error_code: "session_not_found" }),
    ]);
    await expect(auth.signOut(accessToken)).resolves.toBeUndefined();
  });

  it("maps a weak password and an expired session on password change", async () => {
    const { auth } = provider([
      jsonResponse(422, { error_code: "weak_password" }),
      jsonResponse(401, { error_code: "bad_jwt" }),
    ]);
    expect(await auth.updatePassword(accessToken, "x")).toEqual({
      ok: false,
      reason: "weak_password",
    });
    expect(await auth.updatePassword(accessToken, "x")).toEqual({
      ok: false,
      reason: "session_expired",
    });
  });

  it.each([
    ["a network error", new TypeError("fetch failed")],
    ["a 500", jsonResponse(500, {})],
    ["a non-JSON body", new Response("<html>", { status: 400 })],
    ["an unexpected 4xx", jsonResponse(409, { error_code: "conflict" })],
  ])("reports %s as unavailable", async (_label, response) => {
    const { auth } = provider([response]);
    await expect(auth.signInWithPassword("a@b.c", "x")).rejects.toBeInstanceOf(
      AuthUnavailableError,
    );
  });

  it("never puts the email or password in the URL", async () => {
    const { auth, fetchMock } = provider([
      jsonResponse(200, sessionBody),
      jsonResponse(200, {}),
    ]);
    await auth.signInWithPassword("a@b.c", "secret12345");
    await auth.sendPasswordReset(LINK);
    for (const [url] of fetchMock.mock.calls as unknown as [string][]) {
      expect(url).not.toContain("a%40b.c");
      expect(url).not.toContain("a@b.c");
      expect(url).not.toContain("secret");
    }
  });
});
