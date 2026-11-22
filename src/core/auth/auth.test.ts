import { describe, expect, it } from "vitest";

import { parseUserId } from "./identity";
import { checkPassword, PASSWORD_MIN_LENGTH } from "./password-policy";
import { sanitizeNextPath } from "./next-path";

describe("parseUserId", () => {
  it("accepts a UUID and lowercases it", () => {
    expect(parseUserId("0A4E6D7B-1C2D-4E5F-8A9B-0C1D2E3F4A5B")).toBe(
      "0a4e6d7b-1c2d-4e5f-8a9b-0c1d2e3f4a5b",
    );
  });

  it("rejects anything else", () => {
    for (const value of ["", "user-1", undefined, null, 42]) {
      expect(() => parseUserId(value)).toThrow(TypeError);
    }
  });
});

describe("checkPassword", () => {
  it("accepts letters and digits of the minimum length", () => {
    expect(checkPassword("kolejka123")).toBeNull();
    expect(checkPassword("zażółć1234")).toBeNull();
  });

  it("counts characters, not bytes, for the minimum", () => {
    expect(PASSWORD_MIN_LENGTH).toBe(10);
    expect(checkPassword("ąęółżź123")).toBe("too_short");
  });

  it("rejects short passwords", () => {
    expect(checkPassword("abc12")).toBe("too_short");
  });

  it("rejects passwords over bcrypt's 72 bytes", () => {
    expect(checkPassword("a1" + "x".repeat(71))).toBe("too_long");
    expect(checkPassword("1" + "ż".repeat(36))).toBe("too_long");
  });

  it("needs a letter and a digit", () => {
    expect(checkPassword("onlyletters")).toBe("needs_letter_and_digit");
    expect(checkPassword("1234567890")).toBe("needs_letter_and_digit");
  });
});

describe("sanitizeNextPath", () => {
  const fallback = "/app";

  it("keeps same-origin page paths, with query and hash", () => {
    expect(sanitizeNextPath("/app", fallback)).toBe("/app");
    expect(sanitizeNextPath("/account/password?x=1#top", fallback)).toBe(
      "/account/password?x=1#top",
    );
  });

  it("rejects other origins and protocol tricks", () => {
    for (const value of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
      "app",
      "/app\n",
      "",
    ]) {
      expect(sanitizeNextPath(value, fallback)).toBe(fallback);
    }
  });

  it("rejects API paths and non-strings", () => {
    expect(sanitizeNextPath("/api/v1/auth/sign-out", fallback)).toBe(fallback);
    expect(sanitizeNextPath("/api", fallback)).toBe(fallback);
    expect(sanitizeNextPath(undefined, fallback)).toBe(fallback);
    expect(sanitizeNextPath(["/app"], fallback)).toBe(fallback);
    expect(sanitizeNextPath("/" + "a".repeat(600), fallback)).toBe(fallback);
  });

  it("allows paths that only start like the API", () => {
    expect(sanitizeNextPath("/apiary", fallback)).toBe("/apiary");
  });
});
