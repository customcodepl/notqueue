import { describe, expect, it, vi } from "vitest";

import type { AuthSession } from "@/application/ports/auth-provider";

import { createApi } from "../app";
import { FAKE_IDENTITY, FAKE_VALID_TOKEN, fakeApiDeps } from "../testing";

const ORIGIN = "https://preview-abc.notqueue.test";
const session: AuthSession = {
  accessToken: FAKE_VALID_TOKEN,
  refreshToken: "rt",
  expiresAt: new Date("2026-03-29T02:00:00Z"),
  identity: FAKE_IDENTITY,
};

const postJson = (
  app: ReturnType<typeof createApi>,
  path: string,
  body: unknown,
) =>
  app.request(`${ORIGIN}/api/v1${path}`, {
    method: "POST",
    headers: { Origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

describe.each([
  ["/auth/email-link", "sendSignInLink"],
  ["/auth/password-reset", "sendPasswordReset"],
] as const)("POST /api/v1%s", (path, useCase) => {
  it("answers 202 and points the link at this origin's callback", async () => {
    const send = vi.fn(() => Promise.resolve({ ok: true as const }));
    const res = await postJson(
      createApi(fakeApiDeps({ [useCase]: send })),
      path,
      {
        email: "staff@example.com",
        locale: "en",
      },
    );
    expect(res.status).toBe(202);
    expect(send).toHaveBeenCalledWith({
      email: "staff@example.com",
      locale: "en",
      callbackUrl: `${ORIGIN}/api/v1/auth/callback`,
    });
  });

  it("uses the Host the browser asked for, not the server's own hostname", async () => {
    const send = vi.fn(() => Promise.resolve({ ok: true as const }));
    const res = await createApi(fakeApiDeps({ [useCase]: send })).request(
      `http://localhost:3000/api/v1${path}`,
      {
        method: "POST",
        headers: {
          Host: "127.0.0.1:3000",
          Origin: "http://127.0.0.1:3000",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: "staff@example.com", locale: "pl" }),
      },
    );
    expect(res.status).toBe(202);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        callbackUrl: "http://127.0.0.1:3000/api/v1/auth/callback",
      }),
    );
  });

  it("answers 429 when the provider limits emails", async () => {
    const send = vi.fn(() =>
      Promise.resolve({ ok: false as const, reason: "rate_limited" as const }),
    );
    const res = await postJson(
      createApi(fakeApiDeps({ [useCase]: send })),
      path,
      {
        email: "staff@example.com",
        locale: "pl",
      },
    );
    expect(res.status).toBe(429);
  });

  it("rejects an unsupported locale", async () => {
    const res = await postJson(createApi(fakeApiDeps()), path, {
      email: "staff@example.com",
      locale: "de",
    });
    expect(res.status).toBe(400);
  });
});

describe("GET /api/v1/auth/callback", () => {
  const callback = (query: string, completeEmailLink = vi.fn()) =>
    createApi(fakeApiDeps({ completeEmailLink })).request(
      `${ORIGIN}/api/v1/auth/callback${query}`,
    );

  it("signs in from a sign-in link and goes to the app", async () => {
    const complete = vi.fn(() =>
      Promise.resolve({ ok: true as const, session }),
    );
    const res = await callback("?token_hash=abc&type=magiclink", complete);
    expect(complete).toHaveBeenCalledWith("abc", "magiclink");
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe("/app");
    expect(res.headers.getSetCookie()).toHaveLength(2);
  });

  it("sends a reset link to the set-password page", async () => {
    const complete = vi.fn(() =>
      Promise.resolve({ ok: true as const, session }),
    );
    const res = await callback("?token_hash=abc&type=recovery", complete);
    expect(res.headers.get("Location")).toBe("/account/password");
  });

  it("sends a dead link back to the login page without cookies", async () => {
    const complete = vi.fn(() =>
      Promise.resolve({ ok: false as const, reason: "link_invalid" as const }),
    );
    const res = await callback("?token_hash=abc&type=magiclink", complete);
    expect(res.headers.get("Location")).toBe("/login?error=link_invalid");
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it("rejects an unknown link type", async () => {
    const res = await callback("?token_hash=abc&type=signup");
    expect(res.status).toBe(400);
  });
});

describe("PUT /api/v1/me/password", () => {
  const put = (
    deps: Parameters<typeof fakeApiDeps>[0],
    headers: Record<string, string>,
  ) =>
    createApi(fakeApiDeps(deps)).request(`${ORIGIN}/api/v1/me/password`, {
      method: "PUT",
      headers: {
        Origin: ORIGIN,
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify({ password: "kolejka-2026" }),
    });
  const signedIn = { Cookie: `__Host-nq_at=${FAKE_VALID_TOKEN}` };

  it("changes the password of the signed-in user", async () => {
    const changePassword = vi.fn(() => Promise.resolve({ ok: true as const }));
    const res = await put({ changePassword }, signedIn);
    expect(res.status).toBe(204);
    expect(changePassword).toHaveBeenCalledWith(
      FAKE_VALID_TOKEN,
      "kolejka-2026",
    );
  });

  it("answers 401 without a session", async () => {
    const res = await put({}, {});
    expect(res.status).toBe(401);
  });

  it("names the broken rule in validation_failed", async () => {
    const changePassword = vi.fn(() =>
      Promise.resolve({
        ok: false as const,
        reason: "weak_password" as const,
        problem: "needs_letter_and_digit" as const,
      }),
    );
    const res = await put({ changePassword }, signedIn);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      code: "validation_failed",
      errors: [{ path: "body.password", code: "needs_letter_and_digit" }],
    });
  });

  it("answers 401 when the provider says the session expired", async () => {
    const changePassword = vi.fn(() =>
      Promise.resolve({
        ok: false as const,
        reason: "session_expired" as const,
      }),
    );
    const res = await put({ changePassword }, signedIn);
    expect(res.status).toBe(401);
  });
});
