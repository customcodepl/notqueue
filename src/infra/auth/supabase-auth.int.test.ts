import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { UserId } from "@/core/auth/identity";
import { systemClock } from "@/infra/time/system-clock";

import { deleteUser, ensureConfirmedUser } from "./admin";
import {
  LOCAL_PUBLISHABLE_KEY,
  LOCAL_SECRET_KEY,
  LOCAL_SUPABASE_URL,
} from "./env";
import { supabaseAuthProvider } from "./supabase-auth";
import { jwksAccessTokenVerifier } from "./verify";

// Against the real Supabase Auth of the local stack (ADR-0012), with Mailpit
// (port 54324) as the inbox for sign-in and reset links.

const MAILPIT = "http://127.0.0.1:54324";
const REDIRECT_TO = "http://127.0.0.1:3000/api/v1/auth/callback";
const admin = { url: LOCAL_SUPABASE_URL, secretKey: LOCAL_SECRET_KEY };
const auth = supabaseAuthProvider({
  url: LOCAL_SUPABASE_URL,
  publishableKey: LOCAL_PUBLISHABLE_KEY,
});
const verifier = jwksAccessTokenVerifier({
  supabaseUrl: LOCAL_SUPABASE_URL,
  clock: systemClock,
});

const email = `auth-${randomUUID().slice(0, 8)}@test.local`;
const password = "integration-1234";
let userId: UserId;

beforeAll(async () => {
  userId = await ensureConfirmedUser(admin, email, password);
});
afterAll(async () => {
  await deleteUser(admin, userId);
});

interface MailpitSummary {
  ID: string;
  Subject: string;
}

/** Waits for the newest email to `to` with a subject containing `subject`. */
async function waitForEmail(to: string, subject: string, since: number) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const search = await fetch(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`,
    );
    const { messages } = (await search.json()) as {
      messages: (MailpitSummary & { Created: string })[];
    };
    const match = messages.find(
      (m) => m.Subject.includes(subject) && Date.parse(m.Created) >= since,
    );
    if (match) {
      const full = await fetch(`${MAILPIT}/api/v1/message/${match.ID}`);
      return (await full.json()) as { HTML: string };
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No "${subject}" email arrived`);
}

function tokenHashFrom(html: string, type: string): string {
  const match = html.match(
    new RegExp(`token_hash=([^&"]+)&(?:amp;)?type=${type}`),
  );
  if (!match?.[1]) throw new Error("No token hash in the email");
  return match[1];
}

describe("Supabase Auth on the local stack", () => {
  it("signs in with a password; the token verifies against the JWKS", async () => {
    const result = await auth.signInWithPassword(email, password);
    if (!result.ok) throw new Error(`sign-in failed: ${result.reason}`);
    expect(result.session.identity).toMatchObject({ userId, email });
    expect(await verifier.verify(result.session.accessToken)).toEqual(
      result.session.identity,
    );
  });

  it("rejects a wrong password and an unknown address alike", async () => {
    expect(await auth.signInWithPassword(email, "wrong-pass-123")).toEqual({
      ok: false,
      reason: "invalid_credentials",
    });
    expect(
      await auth.signInWithPassword("nobody@test.local", "wrong-pass-123"),
    ).toEqual({ ok: false, reason: "invalid_credentials" });
  });

  it("refreshes a session, and sign-out revokes the refresh token", async () => {
    const signedIn = await auth.signInWithPassword(email, password);
    if (!signedIn.ok) throw new Error("sign-in failed");
    const refreshed = await auth.refresh(signedIn.session.refreshToken);
    if (!refreshed.ok) throw new Error(`refresh failed: ${refreshed.reason}`);
    expect(refreshed.session.identity.userId).toBe(userId);

    await auth.signOut(refreshed.session.accessToken);
    expect(await auth.refresh(refreshed.session.refreshToken)).toEqual({
      ok: false,
      reason: "session_expired",
    });
  });

  it("sends a sign-in link that completes once", async () => {
    const since = Date.now() - 1000;
    expect(
      await auth.sendSignInLink({
        email,
        locale: "pl",
        redirectTo: REDIRECT_TO,
      }),
    ).toEqual({ ok: true });
    const message = await waitForEmail(email, "Link do logowania", since);
    expect(message.HTML).toContain(REDIRECT_TO);
    const hash = tokenHashFrom(message.HTML, "magiclink");

    const completed = await auth.completeEmailLink(hash, "magiclink");
    if (!completed.ok) throw new Error(`link failed: ${completed.reason}`);
    expect(completed.session.identity.userId).toBe(userId);
    expect(await auth.completeEmailLink(hash, "magiclink")).toEqual({
      ok: false,
      reason: "link_invalid",
    });
  });

  it("answers a link request for an unknown address as sent", async () => {
    expect(
      await auth.sendSignInLink({
        email: `nobody-${randomUUID().slice(0, 8)}@test.local`,
        locale: "en",
        redirectTo: REDIRECT_TO,
      }),
    ).toEqual({ ok: true });
  });

  it("resets a password through a recovery link", async () => {
    const since = Date.now() - 1000;
    // Supabase allows one email per address per max_frequency (1 s locally).
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect(
      await auth.sendPasswordReset({
        email,
        locale: "pl",
        redirectTo: REDIRECT_TO,
      }),
    ).toEqual({ ok: true });
    const message = await waitForEmail(email, "Ustaw nowe hasło", since);
    const recovered = await auth.completeEmailLink(
      tokenHashFrom(message.HTML, "recovery"),
      "recovery",
    );
    if (!recovered.ok) throw new Error(`recovery failed: ${recovered.reason}`);

    expect(
      await auth.updatePassword(recovered.session.accessToken, "short"),
    ).toEqual({ ok: false, reason: "weak_password" });
    const next = "integration-5678";
    expect(
      await auth.updatePassword(recovered.session.accessToken, next),
    ).toEqual({ ok: true });
    expect((await auth.signInWithPassword(email, next)).ok).toBe(true);
    await ensureConfirmedUser(admin, email, password);
  });

  it("rejects a forged or garbage access token", async () => {
    expect(await verifier.verify("not-a-token")).toBeNull();
    const signedIn = await auth.signInWithPassword(email, password);
    if (!signedIn.ok) throw new Error("sign-in failed");
    const [header, payload] = signedIn.session.accessToken.split(".");
    expect(await verifier.verify(`${header}.${payload}.forged`)).toBeNull();
  });
});
