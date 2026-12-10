import { describe, expect, it } from "vitest";

import { LOCAL_EMAIL_FROM, LOCAL_SMTP_URL, readEmailConfig } from "./env";

describe("readEmailConfig", () => {
  it("falls back to the local stack's Mailpit off Vercel", () => {
    expect(readEmailConfig({})).toEqual({
      smtpUrl: LOCAL_SMTP_URL,
      from: LOCAL_EMAIL_FROM,
    });
    expect(readEmailConfig({ CI: "true" })?.smtpUrl).toBe(LOCAL_SMTP_URL);
  });

  it("is null on Vercel without SMTP_URL, never the local stack", () => {
    expect(readEmailConfig({ VERCEL: "1" })).toBeNull();
  });

  it("reads a configured relay and needs a sender with it", () => {
    const env = {
      VERCEL: "1",
      SMTP_URL: "smtp://user:key@smtp-relay.example:587",
    };
    expect(() => readEmailConfig(env)).toThrow("EMAIL_FROM is not set");
    expect(
      readEmailConfig({ ...env, EMAIL_FROM: "notqueue <a@b.pl>" }),
    ).toEqual({ smtpUrl: env.SMTP_URL, from: "notqueue <a@b.pl>" });
  });

  it("refuses other URLs, and plain SMTP without credentials on Vercel", () => {
    expect(() => readEmailConfig({ SMTP_URL: "https://x" })).toThrow(
      "SMTP_URL must be",
    );
    expect(() => readEmailConfig({ SMTP_URL: "not a url" })).toThrow(
      "SMTP_URL must be",
    );
    expect(() =>
      readEmailConfig({
        VERCEL: "1",
        SMTP_URL: "smtp://relay:587",
        EMAIL_FROM: "a@b.pl",
      }),
    ).toThrow("needs credentials");
  });

  it("never prints the URL in its errors", () => {
    expect(() =>
      readEmailConfig({
        VERCEL: "1",
        SMTP_URL: "smtp://relay-secret:587",
        EMAIL_FROM: "a@b.pl",
      }),
    ).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining("relay-secret"),
      }),
    );
  });
});
