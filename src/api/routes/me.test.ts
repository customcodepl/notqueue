import { describe, expect, it } from "vitest";

import { createApi } from "../app";
import { Me } from "./me";
import { FAKE_IDENTITY, FAKE_VALID_TOKEN, fakeApiDeps } from "../testing";

const get = (headers: Record<string, string> = {}) =>
  createApi(fakeApiDeps()).request("https://notqueue.test/api/v1/me", {
    headers,
  });

describe("GET /api/v1/me", () => {
  it("answers 401 unauthenticated without credentials", async () => {
    const res = await get();
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe("unauthenticated");
  });

  it("returns the user for a cookie session", async () => {
    const res = await get({ Cookie: `__Host-nq_at=${FAKE_VALID_TOKEN}` });
    expect(res.status).toBe(200);
    expect(Me.parse(await res.json())).toEqual({
      userId: FAKE_IDENTITY.userId,
      email: FAKE_IDENTITY.email,
      displayName: null,
      locale: null,
      isOperator: false,
    });
  });

  it("returns the user for a Bearer token", async () => {
    const res = await get({ Authorization: `Bearer ${FAKE_VALID_TOKEN}` });
    expect(res.status).toBe(200);
  });

  it("answers 401 for an invalid token", async () => {
    const res = await get({ Authorization: "Bearer forged" });
    expect(res.status).toBe(401);
  });
});
