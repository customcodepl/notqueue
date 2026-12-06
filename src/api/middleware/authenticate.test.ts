import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";

import type { AuthSession } from "@/application/ports/auth-provider";
import { AuthUnavailableError } from "@/application/ports/auth-provider";
import { parseUserId } from "@/core/auth/identity";

import { createApi } from "../app";
import type { ApiEnv } from "../context";
import {
  FAKE_IDENTITY,
  FAKE_VALID_TOKEN,
  fakeApiDeps,
  fakeAuthProvider,
  fakeVerifier,
} from "../testing";
import { FakeClock } from "@/core/time/clock";

import { authenticate, identityOf, requireAuth } from "./authenticate";
import { originCheck } from "./origin-check";

const NOW = new Date("2026-12-01T10:00:00Z");

const refreshedSession: AuthSession = {
  accessToken: "refreshed-access",
  refreshToken: "refreshed-refresh",
  expiresAt: new Date(NOW.getTime() + 3600_000),
  identity: {
    userId: parseUserId("22222222-2222-4222-8222-222222222222"),
    email: "other@example.com",
    sessionId: "session-2",
  },
};

/** A small app with the auth middleware and two routes, like `/api/v1`. */
function app(provider = fakeAuthProvider()) {
  const verifier = {
    verify: async (token: string) =>
      token === refreshedSession.accessToken
        ? refreshedSession.identity
        : fakeVerifier.verify(token),
  };
  const hono = new Hono<ApiEnv>();
  hono.use(
    "*",
    authenticate({ verifier, provider, clock: new FakeClock(NOW) }),
    originCheck,
  );
  hono.get("/whoami", (c) =>
    c.json({ identity: c.get("identity"), method: c.get("authMethod") }),
  );
  hono.get("/private", requireAuth, (c) => c.json(identityOf(c)));
  hono.post("/action", (c) => c.json({ ok: true }));
  hono.onError((error, c) =>
    c.json({ error: (error as { code?: string }).code ?? "other" }, 500),
  );
  return hono;
}

const HTTPS = "https://notqueue.test";
const cookie = (access?: string, refresh?: string) =>
  [
    access ? `__Host-nq_at=${access}` : null,
    refresh ? `__Host-nq_rt=${refresh}` : null,
  ]
    .filter(Boolean)
    .join("; ");

describe("authenticate", () => {
  it("leaves a request without credentials signed out", async () => {
    const res = await app().request(`${HTTPS}/whoami`);
    expect(await res.json()).toEqual({ identity: null, method: null });
  });

  it("accepts a valid Bearer token", async () => {
    const res = await app().request(`${HTTPS}/whoami`, {
      headers: { Authorization: `Bearer ${FAKE_VALID_TOKEN}` },
    });
    expect(await res.json()).toEqual({
      identity: FAKE_IDENTITY,
      method: "bearer",
    });
  });

  it("ignores cookies when a Bearer token is sent", async () => {
    const res = await app().request(`${HTTPS}/whoami`, {
      headers: {
        Authorization: "Bearer wrong",
        Cookie: cookie(FAKE_VALID_TOKEN),
      },
    });
    expect(await res.json()).toEqual({ identity: null, method: "bearer" });
  });

  it("accepts a valid access cookie without refreshing", async () => {
    const provider = fakeAuthProvider();
    const res = await app(provider).request(`${HTTPS}/whoami`, {
      headers: { Cookie: cookie(FAKE_VALID_TOKEN, "rt") },
    });
    expect(await res.json()).toEqual({
      identity: FAKE_IDENTITY,
      method: "cookie",
    });
    expect(provider.refresh).not.toHaveBeenCalled();
    expect(res.headers.get("Set-Cookie")).toBeNull();
  });

  it("refreshes an expired cookie session and sets new cookies", async () => {
    const refresh = vi.fn(() =>
      Promise.resolve({ ok: true as const, session: refreshedSession }),
    );
    const res = await app(fakeAuthProvider({ refresh })).request(
      `${HTTPS}/whoami`,
      { headers: { Cookie: cookie("expired", "old-refresh") } },
    );
    expect(refresh).toHaveBeenCalledWith("old-refresh");
    expect((await res.json()).identity).toEqual(refreshedSession.identity);
    const setCookie = res.headers.getSetCookie();
    expect(setCookie).toHaveLength(2);
    expect(setCookie[0]).toMatch(
      /^__Host-nq_at=refreshed-access; Max-Age=3600; Path=\/; HttpOnly; Secure; SameSite=Lax$/,
    );
    expect(setCookie[1]).toMatch(
      /^__Host-nq_rt=refreshed-refresh; Max-Age=2592000; Path=\/; HttpOnly; Secure; SameSite=Lax$/,
    );
  });

  it("clears the cookies when the refresh token is dead", async () => {
    const refresh = vi.fn(() =>
      Promise.resolve({
        ok: false as const,
        reason: "session_expired" as const,
      }),
    );
    const res = await app(fakeAuthProvider({ refresh })).request(
      `${HTTPS}/whoami`,
      { headers: { Cookie: cookie(undefined, "dead") } },
    );
    expect((await res.json()).identity).toBeNull();
    const cleared = res.headers.getSetCookie();
    expect(cleared).toHaveLength(2);
    for (const value of cleared) expect(value).toContain("Max-Age=0");
  });

  it("uses unprefixed, non-Secure cookies on local http", async () => {
    const refresh = vi.fn(() =>
      Promise.resolve({ ok: true as const, session: refreshedSession }),
    );
    const res = await app(fakeAuthProvider({ refresh })).request(
      "http://127.0.0.1:3000/whoami",
      { headers: { Cookie: "nq_rt=old" } },
    );
    expect((await res.json()).identity).toEqual(refreshedSession.identity);
    const [access] = res.headers.getSetCookie();
    expect(access).toMatch(/^nq_at=refreshed-access;/);
    expect(access).not.toContain("Secure");
  });

  it("lets an unavailable provider surface as an error", async () => {
    const refresh = vi.fn(() => Promise.reject(new AuthUnavailableError()));
    const res = await app(fakeAuthProvider({ refresh })).request(
      `${HTTPS}/whoami`,
      { headers: { Cookie: cookie(undefined, "rt") } },
    );
    expect(res.status).toBe(500);
  });
});

describe("requireAuth", () => {
  it("rejects a signed-out request", async () => {
    const res = await app().request(`${HTTPS}/private`);
    expect(await res.json()).toEqual({ error: "unauthenticated" });
  });

  it("passes the identity to the route", async () => {
    const res = await app().request(`${HTTPS}/private`, {
      headers: { Cookie: cookie(FAKE_VALID_TOKEN) },
    });
    expect(await res.json()).toEqual(FAKE_IDENTITY);
  });
});

describe("originCheck", () => {
  const post = (headers: Record<string, string>) =>
    app().request(`${HTTPS}/action`, { method: "POST", headers });

  it("accepts a cookie POST from the app's own origin", async () => {
    const res = await post({ Origin: HTTPS, Cookie: cookie(FAKE_VALID_TOKEN) });
    expect(res.status).toBe(200);
  });

  it("rejects a POST from another origin, with or without cookies", async () => {
    for (const headers of [
      {
        Origin: "https://evil.example",
        Cookie: cookie(FAKE_VALID_TOKEN),
      } as Record<string, string>,
      { Origin: "https://evil.example" },
    ]) {
      expect(await (await post(headers)).json()).toEqual({
        error: "origin_mismatch",
      });
    }
  });

  it("compares with the Host header, which `next dev` doesn't put in the URL", async () => {
    const res = await app().request("http://localhost:3000/action", {
      method: "POST",
      headers: {
        Host: "127.0.0.1:3000",
        Origin: "http://127.0.0.1:3000",
        Cookie: `nq_at=${FAKE_VALID_TOKEN}`,
      },
    });
    expect(res.status).toBe(200);
    const foreign = await app().request("http://localhost:3000/action", {
      method: "POST",
      headers: { Host: "127.0.0.1:3000", Origin: "http://localhost:3000" },
    });
    expect(await foreign.json()).toEqual({ error: "origin_mismatch" });
  });

  it("rejects a cookie POST without an Origin", async () => {
    const res = await post({ Cookie: cookie(FAKE_VALID_TOKEN) });
    expect(await res.json()).toEqual({ error: "origin_mismatch" });
  });

  it("accepts a POST without cookies or Origin, and any Bearer POST", async () => {
    expect((await post({})).status).toBe(200);
    expect(
      (
        await post({
          Authorization: `Bearer ${FAKE_VALID_TOKEN}`,
          Origin: "https://other.example",
        })
      ).status,
    ).toBe(200);
  });

  it("doesn't check safe methods", async () => {
    const res = await app().request(`${HTTPS}/whoami`, {
      headers: { Origin: "https://evil.example" },
    });
    expect(res.status).toBe(200);
  });
});

describe("the /api/v1 app", () => {
  it("answers an unavailable auth provider with 503 auth_unavailable and reports it", async () => {
    const deps = fakeApiDeps({
      auth: {
        verifier: {
          verify: () => Promise.reject(new AuthUnavailableError()),
        },
        provider: fakeAuthProvider(),
      },
    });
    const res = await createApi(deps).request(`${HTTPS}/api/v1/health`, {
      headers: { Cookie: cookie("token") },
    });
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: "auth_unavailable" });
    expect(deps.reportError).toHaveBeenCalled();
  });
});
