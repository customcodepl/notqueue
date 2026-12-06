import { randomUUID } from "node:crypto";

import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
  type JWK,
} from "jose";
import { beforeAll, describe, expect, it } from "vitest";

import { AuthUnavailableError } from "@/application/ports/auth-provider";
import { FakeClock } from "@/core/time/clock";

import {
  ACCESS_TOKEN_AUDIENCE,
  issuerFor,
  jwksAccessTokenVerifier,
} from "./verify";

const SUPABASE_URL = "https://project.supabase.co";
const NOW = new Date("2026-11-22T12:00:00Z");

let privateKey: CryptoKey;
let otherKey: CryptoKey;
let publicJwk: JWK;

beforeAll(async () => {
  const pair = await generateKeyPair("ES256");
  privateKey = pair.privateKey;
  publicJwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "ES256" };
  otherKey = (await generateKeyPair("ES256")).privateKey;
});

function verifier(clock = new FakeClock(NOW)) {
  return jwksAccessTokenVerifier({
    supabaseUrl: SUPABASE_URL,
    clock,
    keys: createLocalJWKSet({ keys: [publicJwk] }),
  });
}

interface TokenOptions {
  key?: CryptoKey;
  kid?: string;
  issuer?: string;
  audience?: string;
  expiresAt?: Date;
  claims?: Record<string, unknown>;
}

const userId = randomUUID();

function token(options: TokenOptions = {}) {
  const expires = options.expiresAt ?? new Date(NOW.getTime() + 3600_000);
  return new SignJWT({
    email: "staff@example.com",
    session_id: "session-1",
    role: "authenticated",
    ...options.claims,
  })
    .setProtectedHeader({ alg: "ES256", kid: options.kid ?? "k1" })
    .setSubject(userId)
    .setIssuer(options.issuer ?? issuerFor(SUPABASE_URL))
    .setAudience(options.audience ?? ACCESS_TOKEN_AUDIENCE)
    .setIssuedAt(Math.floor(NOW.getTime() / 1000) - 60)
    .setExpirationTime(Math.floor(expires.getTime() / 1000))
    .sign(options.key ?? privateKey);
}

describe("jwksAccessTokenVerifier", () => {
  it("returns the identity of a valid token", async () => {
    expect(await verifier().verify(await token())).toEqual({
      userId,
      email: "staff@example.com",
      sessionId: "session-1",
    });
  });

  it("rejects an expired token, using the injected clock", async () => {
    const expiring = await token({
      expiresAt: new Date(NOW.getTime() + 60_000),
    });
    const clock = new FakeClock(NOW);
    expect(await verifier(clock).verify(expiring)).not.toBeNull();
    clock.set(new Date(NOW.getTime() + 120_000));
    expect(await verifier(clock).verify(expiring)).toBeNull();
  });

  it("rejects a token signed with another key", async () => {
    expect(await verifier().verify(await token({ key: otherKey }))).toBeNull();
  });

  it.each<[string, TokenOptions]>([
    ["from another issuer", { issuer: "https://other.supabase.co/auth/v1" }],
    ["for another audience", { audience: "anon" }],
    ["with an unknown key ID", { kid: "k2" }],
    ["without a session", { claims: { session_id: undefined } }],
    ["without an email", { claims: { email: undefined } }],
  ])("rejects a token %s", async (_label, options) => {
    expect(await verifier().verify(await token(options))).toBeNull();
  });

  it("rejects a token whose subject isn't a UUID", async () => {
    const signed = await new SignJWT({ email: "a@b.c", session_id: "s" })
      .setProtectedHeader({ alg: "ES256", kid: "k1" })
      .setSubject("service")
      .setIssuer(issuerFor(SUPABASE_URL))
      .setAudience(ACCESS_TOKEN_AUDIENCE)
      .setExpirationTime(Math.floor(NOW.getTime() / 1000) + 3600)
      .sign(privateKey);
    expect(await verifier().verify(signed)).toBeNull();
  });

  it("rejects unsigned and malformed tokens", async () => {
    const [header, payload] = (await token()).split(".");
    const none = Buffer.from(JSON.stringify({ alg: "none" })).toString(
      "base64url",
    );
    for (const value of [
      `${none}.${payload}.`,
      `${header}.${payload}`,
      "garbage",
      "",
    ]) {
      expect(await verifier().verify(value)).toBeNull();
    }
  });

  it("reports an unreachable key set as unavailable", async () => {
    const failing = jwksAccessTokenVerifier({
      supabaseUrl: SUPABASE_URL,
      clock: new FakeClock(NOW),
      keys: () => Promise.reject(new TypeError("fetch failed")),
    });
    await expect(failing.verify(await token())).rejects.toBeInstanceOf(
      AuthUnavailableError,
    );
  });
});
