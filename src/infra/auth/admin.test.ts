import { describe, expect, it, vi } from "vitest";

import { AuthUnavailableError } from "@/application/ports/auth-provider";

import { supabaseAuthAdmin } from "./admin";

// Error mapping of the auth admin adapter with a fake fetch. The real API is
// covered by admin.int.test.ts on the local stack.

const config = { url: "https://p.supabase.co", secretKey: "secret" };
const ID = "11111111-1111-4111-8111-111111111111";

function fetchAnswering(...answers: [number, unknown][]) {
  const fetchImpl = vi.fn<typeof fetch>();
  for (const [status, body] of answers) {
    fetchImpl.mockResolvedValueOnce(
      new Response(JSON.stringify(body), { status }),
    );
  }
  return fetchImpl;
}

describe("supabaseAuthAdmin", () => {
  it("sends the secret key and finds an exact match only", async () => {
    const fetchImpl = fetchAnswering([
      200,
      {
        users: [
          { id: "22222222-2222-4222-8222-222222222222", email: "xola@x.pl" },
          { id: ID, email: "Ola@x.pl" },
        ],
      },
    ]);
    const admin = supabaseAuthAdmin(config, fetchImpl);
    expect(await admin.findUserIdByEmail("ola@x.pl")).toBe(ID);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(
      "https://p.supabase.co/auth/v1/admin/users?filter=ola%40x.pl&page=1&per_page=50",
    );
    expect(init?.headers).toMatchObject({ Authorization: "Bearer secret" });
  });

  it("finds nothing when no address matches exactly", async () => {
    const admin = supabaseAuthAdmin(
      config,
      fetchAnswering([200, { users: [{ id: ID, email: "xola@x.pl" }] }]),
    );
    expect(await admin.findUserIdByEmail("ola@x.pl")).toBeNull();
  });

  it.each([
    [{ error_code: "email_exists" }, "account_exists"],
    [{ error_code: "weak_password" }, "weak_password"],
  ])("maps %j to %s", async (body, reason) => {
    const admin = supabaseAuthAdmin(config, fetchAnswering([422, body]));
    expect(await admin.createConfirmedUser("ola@x.pl", "pass")).toEqual({
      ok: false,
      reason,
    });
  });

  it("treats anything else as the provider being unavailable", async () => {
    const admin = supabaseAuthAdmin(
      config,
      fetchAnswering([401, { error_code: "no_authorization" }]),
    );
    await expect(admin.findUserIdByEmail("ola@x.pl")).rejects.toThrow(
      AuthUnavailableError,
    );
    const failing = supabaseAuthAdmin(config, () =>
      Promise.reject(new TypeError("fetch failed")),
    );
    await expect(
      failing.createConfirmedUser("ola@x.pl", "pass"),
    ).rejects.toThrow(AuthUnavailableError);
  });
});
