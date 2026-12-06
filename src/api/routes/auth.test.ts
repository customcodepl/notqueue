import { describe, expect, it, vi } from "vitest";

import type { AuthSession } from "@/application/ports/auth-provider";

import { createApi } from "../app";
import { Problem } from "../schemas/problem";
import { FAKE_IDENTITY, FAKE_VALID_TOKEN, fakeApiDeps } from "../testing";

const ORIGIN = "https://notqueue.test";
const session: AuthSession = {
  accessToken: FAKE_VALID_TOKEN,
  refreshToken: "refresh-token",
  // fakeApiDeps' clock is at 2026-03-29T01:00:00Z: one hour left.
  expiresAt: new Date("2026-03-29T02:00:00Z"),
  identity: FAKE_IDENTITY,
};

function post(
  app: ReturnType<typeof createApi>,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  return app.request(`${ORIGIN}/api/v1${path}`, {
    method: "POST",
    headers: { Origin: ORIGIN, "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("POST /api/v1/auth/sign-in", () => {
  it("sets the session cookies and answers 204", async () => {
    const signIn = vi.fn(() => Promise.resolve({ ok: true as const, session }));
    const res = await post(
      createApi(fakeApiDeps({ signIn })),
      "/auth/sign-in",
      {
        email: "staff@example.com",
        password: "secret-123",
      },
    );
    expect(res.status).toBe(204);
    expect(signIn).toHaveBeenCalledWith("staff@example.com", "secret-123");
    const cookies = res.headers.getSetCookie();
    expect(cookies[0]).toMatch(
      /^__Host-nq_at=valid-access-token; Max-Age=3600;/,
    );
    expect(cookies[1]).toMatch(/^__Host-nq_rt=refresh-token; Max-Age=2592000;/);
    expect(await res.text()).toBe("");
  });

  it.each([
    ["invalid_credentials", 401],
    ["email_not_confirmed", 403],
    ["rate_limited", 429],
  ] as const)("answers %s with %i and no cookies", async (reason, status) => {
    const signIn = vi.fn(() => Promise.resolve({ ok: false as const, reason }));
    const res = await post(
      createApi(fakeApiDeps({ signIn })),
      "/auth/sign-in",
      {
        email: "staff@example.com",
        password: "x",
      },
    );
    expect(res.status).toBe(status);
    expect(res.headers.getSetCookie()).toEqual([]);
    const body = Problem.parse(await res.json());
    expect(body.code).toBe(reason);
    expect(JSON.stringify(body)).not.toContain("staff@example.com");
  });

  it("rejects a malformed body before calling the provider", async () => {
    const signIn = vi.fn();
    const res = await post(
      createApi(fakeApiDeps({ signIn })),
      "/auth/sign-in",
      {
        email: "not-an-email",
      },
    );
    expect(res.status).toBe(400);
    expect(signIn).not.toHaveBeenCalled();
  });

  it("rejects a sign-in posted from another origin", async () => {
    const signIn = vi.fn();
    const res = await post(
      createApi(fakeApiDeps({ signIn })),
      "/auth/sign-in",
      { email: "staff@example.com", password: "x" },
      { Origin: "https://evil.example" },
    );
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("origin_mismatch");
    expect(signIn).not.toHaveBeenCalled();
  });
});

describe("POST /api/v1/auth/sign-out", () => {
  it("revokes the cookie session and clears the cookies", async () => {
    const signOut = vi.fn(() => Promise.resolve());
    const res = await post(
      createApi(fakeApiDeps({ signOut })),
      "/auth/sign-out",
      undefined,
      {
        Cookie: `__Host-nq_at=${FAKE_VALID_TOKEN}; __Host-nq_rt=rt`,
      },
    );
    expect(res.status).toBe(204);
    expect(signOut).toHaveBeenCalledWith(FAKE_VALID_TOKEN);
    for (const cookie of res.headers.getSetCookie())
      expect(cookie).toContain("Max-Age=0");
  });

  it("answers 204 when nobody is signed in", async () => {
    const signOut = vi.fn(() => Promise.resolve());
    const res = await post(
      createApi(fakeApiDeps({ signOut })),
      "/auth/sign-out",
    );
    expect(res.status).toBe(204);
    expect(signOut).toHaveBeenCalledWith(null);
  });
});

describe("GET /api/v1/auth/refresh", () => {
  const get = (query: string, headers: Record<string, string> = {}) =>
    createApi(fakeApiDeps()).request(`${ORIGIN}/api/v1/auth/refresh${query}`, {
      headers,
    });

  it("goes back to a same-origin next path when signed in", async () => {
    const res = await get("?next=%2Faccount%2Fpassword", {
      Cookie: `__Host-nq_at=${FAKE_VALID_TOKEN}`,
    });
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe("/account/password");
  });

  it("sends a signed-out user to the login page, keeping next", async () => {
    const res = await get("?next=%2Fapp");
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe("/login?next=%2Fapp");
  });

  it("never redirects to another origin", async () => {
    const res = await get("?next=https%3A%2F%2Fevil.example", {
      Cookie: `__Host-nq_at=${FAKE_VALID_TOKEN}`,
    });
    expect(res.headers.get("Location")).toBe("/app");
  });
});
