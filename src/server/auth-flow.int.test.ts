import { afterAll, describe, expect, it } from "vitest";

import { createApi } from "@/api/app";
import { fakeApiDeps } from "@/api/testing";
import { changePassword } from "@/application/auth/change-password";
import {
  completeEmailLink,
  sendPasswordReset,
  sendSignInLink,
} from "@/application/auth/email-links";
import { getMe } from "@/application/auth/get-me";
import { signInWithPassword } from "@/application/auth/sign-in";
import { signOut } from "@/application/auth/sign-out";
import { linkFrom, waitForEmail } from "@/infra/auth/mailpit";
import { supabaseAuthProvider } from "@/infra/auth/supabase-auth";
import { jwksAccessTokenVerifier } from "@/infra/auth/verify";
import { LOCAL_PUBLISHABLE_KEY, LOCAL_SUPABASE_URL } from "@/infra/auth/env";
import { createDb } from "@/infra/db/client";
import { LOCAL_API_DATABASE_URL } from "@/infra/db/env";
import {
  DEMO_STAFF_EMAIL,
  DEMO_STAFF_PASSWORD,
  seedDemoStaff,
} from "@/infra/auth/demo-staff";
import { drizzleUserUnitOfWork } from "@/infra/db/unit-of-work";
import { systemClock } from "@/infra/time/system-clock";

// The whole sign-in flow through `/api/v1` with the real adapters: Supabase
// Auth of the local stack, and the database as the runtime role
// `notqueue_api` (ADR-0022, ADR-0030), as in production.

const { db, pool } = createDb(LOCAL_API_DATABASE_URL, 1);
afterAll(() => pool.end());

const provider = supabaseAuthProvider({
  url: LOCAL_SUPABASE_URL,
  publishableKey: LOCAL_PUBLISHABLE_KEY,
});
const users = drizzleUserUnitOfWork(() => db);
const api = createApi({
  ...fakeApiDeps(),
  clock: systemClock,
  auth: {
    verifier: jwksAccessTokenVerifier({
      supabaseUrl: LOCAL_SUPABASE_URL,
      clock: systemClock,
    }),
    provider,
  },
  signIn: signInWithPassword({ provider, users }),
  signOut: signOut({ provider }),
  getMe: getMe({ users }),
  sendSignInLink: sendSignInLink({ provider }),
  sendPasswordReset: sendPasswordReset({ provider }),
  completeEmailLink: completeEmailLink({ provider, users }),
  changePassword: changePassword({ provider }),
});

const ORIGIN = "http://127.0.0.1:3000";

function cookieHeader(setCookies: string[]): string {
  return setCookies.map((value) => value.split(";")[0]).join("; ");
}

describe("the sign-in flow on the local stack", () => {
  it("signs in, reads /me, signs out, and /me then answers 401", async () => {
    await seedDemoStaff();

    const signIn = await api.request(`${ORIGIN}/api/v1/auth/sign-in`, {
      method: "POST",
      headers: { Origin: ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({
        email: DEMO_STAFF_EMAIL.toUpperCase(),
        password: DEMO_STAFF_PASSWORD,
      }),
    });
    expect(signIn.status).toBe(204);
    const cookies = cookieHeader(signIn.headers.getSetCookie());
    expect(cookies).toMatch(/^nq_at=.+; nq_rt=.+$/);

    const me = await api.request(`${ORIGIN}/api/v1/me`, {
      headers: { Cookie: cookies },
    });
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({
      email: DEMO_STAFF_EMAIL,
      displayName: null,
      locale: null,
    });

    const out = await api.request(`${ORIGIN}/api/v1/auth/sign-out`, {
      method: "POST",
      headers: { Origin: ORIGIN, Cookie: cookies },
    });
    expect(out.status).toBe(204);

    // The access token is still valid for up to an hour (ADR-0029), but the
    // refresh token is revoked: with only the refresh cookie, /me is 401.
    const refreshOnly = cookies
      .split("; ")
      .filter((c) => c.startsWith("nq_rt"));
    const after = await api.request(`${ORIGIN}/api/v1/me`, {
      headers: { Cookie: refreshOnly.join("; ") },
    });
    expect(after.status).toBe(401);
  });

  it("answers a wrong password with 401 invalid_credentials", async () => {
    const res = await api.request(`${ORIGIN}/api/v1/auth/sign-in`, {
      method: "POST",
      headers: { Origin: ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({
        email: DEMO_STAFF_EMAIL,
        password: "wrong-pass-1",
      }),
    });
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe("invalid_credentials");
  });

  it("signs in with an emailed link", async () => {
    await seedDemoStaff();
    const since = Date.now() - 1000;
    const asked = await api.request(`${ORIGIN}/api/v1/auth/email-link`, {
      method: "POST",
      headers: { Origin: ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({ email: DEMO_STAFF_EMAIL, locale: "pl" }),
    });
    expect(asked.status).toBe(202);

    const { html } = await waitForEmail(
      DEMO_STAFF_EMAIL,
      "Link do logowania",
      since,
    );
    const link = linkFrom(html, "magiclink");
    expect(link.origin).toBe(ORIGIN);

    const landed = await api.request(link.toString());
    expect(landed.status).toBe(303);
    expect(landed.headers.get("Location")).toBe("/app");
    const me = await api.request(`${ORIGIN}/api/v1/me`, {
      headers: { Cookie: cookieHeader(landed.headers.getSetCookie()) },
    });
    expect(me.status).toBe(200);
  });

  it("resets a password with an emailed link", async () => {
    await seedDemoStaff();
    // Supabase sends one email per address per second (max_frequency).
    await new Promise((resolve) => setTimeout(resolve, 1100));
    const since = Date.now() - 1000;
    const asked = await api.request(`${ORIGIN}/api/v1/auth/password-reset`, {
      method: "POST",
      headers: { Origin: ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({ email: DEMO_STAFF_EMAIL, locale: "en" }),
    });
    expect(asked.status).toBe(202);

    const { html } = await waitForEmail(
      DEMO_STAFF_EMAIL,
      "Ustaw nowe hasło",
      since,
    );
    const landed = await api.request(linkFrom(html, "recovery").toString());
    expect(landed.headers.get("Location")).toBe("/account/password");
    const cookies = cookieHeader(landed.headers.getSetCookie());

    const next = "nowe-haslo-2026";
    const changed = await api.request(`${ORIGIN}/api/v1/me/password`, {
      method: "PUT",
      headers: {
        Origin: ORIGIN,
        Cookie: cookies,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ password: next }),
    });
    expect(changed.status).toBe(204);

    const withNew = await api.request(`${ORIGIN}/api/v1/auth/sign-in`, {
      method: "POST",
      headers: { Origin: ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({ email: DEMO_STAFF_EMAIL, password: next }),
    });
    expect(withNew.status).toBe(204);
    // Back to the documented local password.
    await seedDemoStaff();
  });

  it("sends a used link back to the login page", async () => {
    const res = await api.request(
      `${ORIGIN}/api/v1/auth/callback?token_hash=used-or-forged&type=magiclink`,
    );
    expect(res.headers.get("Location")).toBe("/login?error=link_invalid");
  });
});
