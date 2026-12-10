import { describe, expect, it } from "vitest";

import {
  LOCAL_PUBLISHABLE_KEY,
  LOCAL_SECRET_KEY,
  LOCAL_SUPABASE_URL,
  readAuthAdminConfig,
  readAuthConfig,
} from "./env";

describe("readAuthConfig", () => {
  it("falls back to the local stack outside CI and Vercel", () => {
    expect(readAuthConfig({})).toEqual({
      url: LOCAL_SUPABASE_URL,
      publishableKey: LOCAL_PUBLISHABLE_KEY,
    });
  });

  it("requires both values in CI and on Vercel", () => {
    expect(() => readAuthConfig({ CI: "true" })).toThrow(
      "SUPABASE_URL is not set",
    );
    expect(() =>
      readAuthConfig({ VERCEL: "1", SUPABASE_URL: "https://p.supabase.co" }),
    ).toThrow("SUPABASE_PUBLISHABLE_KEY is not set");
  });

  it("accepts https URLs and strips a trailing slash", () => {
    expect(
      readAuthConfig({
        VERCEL: "1",
        SUPABASE_URL: "https://p.supabase.co/",
        SUPABASE_PUBLISHABLE_KEY: "sb_publishable_p",
      }),
    ).toEqual({
      url: "https://p.supabase.co",
      publishableKey: "sb_publishable_p",
    });
  });

  it("rejects plain http outside the local stack, without printing the value", () => {
    try {
      readAuthConfig({ SUPABASE_URL: "http://p.supabase.co" });
      expect.unreachable();
    } catch (error) {
      expect((error as Error).message).not.toContain("p.supabase.co");
    }
  });
});

describe("readAuthAdminConfig", () => {
  it("falls back to the local stack's secret key outside CI and Vercel", () => {
    expect(readAuthAdminConfig({})).toEqual({
      url: LOCAL_SUPABASE_URL,
      secretKey: LOCAL_SECRET_KEY,
    });
  });

  it("doesn't fall back to the local key for a hosted project", () => {
    expect(() =>
      readAuthAdminConfig({
        SUPABASE_URL: "https://p.supabase.co",
        SUPABASE_PUBLISHABLE_KEY: "pub",
      }),
    ).toThrow("SUPABASE_SECRET_KEY is not set");
  });

  it("never prints the secret key in its errors", () => {
    expect(() =>
      readAuthAdminConfig({
        VERCEL: "1",
        SUPABASE_URL: "http://p.example",
        SUPABASE_PUBLISHABLE_KEY: "pub",
        SUPABASE_SECRET_KEY: "sb_secret_x",
      }),
    ).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining("sb_secret_x"),
      }),
    );
  });

  it("refuses the publishable key and malformed values, without printing them", () => {
    const hosted = {
      VERCEL: "1",
      SUPABASE_URL: "https://p.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: "pub",
    };
    expect(() =>
      readAuthAdminConfig({
        ...hosted,
        SUPABASE_SECRET_KEY: "sb_publishable_abc123",
      }),
    ).toThrow("holds the publishable key");
    for (const value of [
      '"sb_secret_abc123"',
      "sb_secret_abc123\n",
      " sb_secret_abc123",
      "SUPABASE_SECRET_KEY=sb_secret_abc123",
      "eyJhbGciOiJIUzI1NiJ9.e30.x",
    ]) {
      expect(() =>
        readAuthAdminConfig({ ...hosted, SUPABASE_SECRET_KEY: value }),
      ).toThrow(
        expect.objectContaining({
          message: expect.not.stringContaining("abc123") as string,
        }),
      );
      expect(() =>
        readAuthAdminConfig({ ...hosted, SUPABASE_SECRET_KEY: value }),
      ).toThrow("must be a Supabase secret key");
    }
  });

  it("requires the secret key on Vercel", () => {
    expect(() =>
      readAuthAdminConfig({
        VERCEL: "1",
        SUPABASE_URL: "https://p.supabase.co",
        SUPABASE_PUBLISHABLE_KEY: "pub",
      }),
    ).toThrow("SUPABASE_SECRET_KEY is not set");
    expect(
      readAuthAdminConfig({
        VERCEL: "1",
        SUPABASE_URL: "https://p.supabase.co",
        SUPABASE_PUBLISHABLE_KEY: "pub",
        SUPABASE_SECRET_KEY: "sb_secret_x",
      }).secretKey,
    ).toBe("sb_secret_x");
  });
});
