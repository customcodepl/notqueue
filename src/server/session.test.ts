import { describe, expect, it } from "vitest";

import { FAKE_IDENTITY, FAKE_VALID_TOKEN, fakeVerifier } from "@/api/testing";

import { resolveAuthContext, signInRedirectPath } from "./session";

describe("resolveAuthContext", () => {
  it("is signed in with a valid access token", async () => {
    expect(
      await resolveAuthContext(
        { accessToken: FAKE_VALID_TOKEN, refreshToken: "rt" },
        fakeVerifier,
      ),
    ).toEqual({
      status: "signed_in",
      identity: FAKE_IDENTITY,
      accessToken: FAKE_VALID_TOKEN,
    });
  });

  it("is expired with an invalid or missing access token and a refresh token", async () => {
    for (const accessToken of ["expired", undefined]) {
      expect(
        await resolveAuthContext(
          { accessToken, refreshToken: "rt" },
          fakeVerifier,
        ),
      ).toEqual({ status: "expired" });
    }
  });

  it("is signed out without a usable cookie", async () => {
    expect(
      await resolveAuthContext(
        { accessToken: "expired", refreshToken: undefined },
        fakeVerifier,
      ),
    ).toEqual({ status: "signed_out" });
    expect(
      await resolveAuthContext(
        { accessToken: undefined, refreshToken: undefined },
        fakeVerifier,
      ),
    ).toEqual({ status: "signed_out" });
  });
});

describe("signInRedirectPath", () => {
  it("refreshes an expired session and comes back", () => {
    expect(signInRedirectPath({ status: "expired" }, "/app?x=1")).toBe(
      "/api/v1/auth/refresh?next=%2Fapp%3Fx%3D1",
    );
  });

  it("sends a signed-out visitor to the login page", () => {
    expect(signInRedirectPath({ status: "signed_out" }, "/app")).toBe(
      "/login?next=%2Fapp",
    );
  });
});
