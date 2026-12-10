import { describe, expect, it, vi } from "vitest";

import { callApi, errorMessageCode } from "./api-client";
import { isLinkKind, maskEmail } from "./pending-email";

describe("callApi", () => {
  it("sends JSON to /api/v1 and reports success", async () => {
    const fetchImpl = vi.fn(() =>
      Promise.resolve(new Response(null, { status: 204 })),
    );
    const result = await callApi(
      "/auth/sign-in",
      { method: "POST", body: { email: "a@b.c" } },
      fetchImpl,
    );
    expect(result).toEqual({ ok: true, status: 204, data: null });
    expect(fetchImpl).toHaveBeenCalledWith("/api/v1/auth/sign-in", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: '{"email":"a@b.c"}',
    });
  });

  it("returns the JSON body of a success", async () => {
    const result = await callApi(
      "/invitations/preview",
      { method: "POST" },
      () => Promise.resolve(Response.json({ role: "staff" }, { status: 200 })),
    );
    expect(result).toEqual({ ok: true, status: 200, data: { role: "staff" } });
  });

  it("returns the problem code and field errors", async () => {
    const problem = {
      code: "validation_failed",
      errors: [{ path: "body.password", code: "too_short" }, { bad: 1 }],
    };
    const result = await callApi("/me/password", { method: "PUT" }, () =>
      Promise.resolve(Response.json(problem, { status: 400 })),
    );
    expect(result).toEqual({
      ok: false,
      status: 400,
      code: "validation_failed",
      errors: [{ path: "body.password", code: "too_short" }],
    });
  });

  it("reads a body that isn't a problem as internal_error", async () => {
    const result = await callApi("/auth/sign-out", { method: "POST" }, () =>
      Promise.resolve(new Response("<html>", { status: 502 })),
    );
    expect(result).toMatchObject({ ok: false, code: "internal_error" });
  });

  it("reads a network failure as service_unavailable", async () => {
    const result = await callApi("/auth/sign-out", { method: "POST" }, () =>
      Promise.reject(new TypeError("offline")),
    );
    expect(result).toMatchObject({
      ok: false,
      status: 0,
      code: "service_unavailable",
    });
  });
});

describe("errorMessageCode", () => {
  it("keeps codes with a message and maps the rest to internal_error", () => {
    expect(errorMessageCode("invalid_credentials")).toBe("invalid_credentials");
    expect(errorMessageCode("tenant_suspended")).toBe("internal_error");
  });
});

describe("maskEmail", () => {
  it("keeps the first character and the domain", () => {
    expect(maskEmail("michal@example.com")).toBe("m•••@example.com");
    expect(maskEmail("ż@example.pl")).toBe("ż•••@example.pl");
  });

  it("masks something that isn't an address entirely", () => {
    expect(maskEmail("@example.com")).toBe("•••");
    expect(maskEmail("nobody")).toBe("•••");
  });
});

describe("isLinkKind", () => {
  it("accepts only the two kinds", () => {
    expect(isLinkKind("link")).toBe(true);
    expect(isLinkKind("reset")).toBe(true);
    expect(isLinkKind("other")).toBe(false);
  });
});
