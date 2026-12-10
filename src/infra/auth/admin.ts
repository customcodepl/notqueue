import type { AuthAdmin } from "@/application/ports/auth-admin";
import { AuthUnavailableError } from "@/application/ports/auth-provider";
import { parseUserId } from "@/core/auth/identity";

import type { AuthAdminConfig } from "./env";

// The `AuthAdmin` adapter: Supabase Auth admin calls with the secret key
// (ADR-0038). Request bodies and responses hold email addresses and
// passwords: nothing here logs them. Helpers that reset passwords or delete
// users live in `admin-fixtures.ts`, which the request path may not import.

type AdminConfig = AuthAdminConfig;

const PER_PAGE = 50;
const MAX_PAGES = 20;

/**
 * The `AuthAdmin` port on Supabase Auth's admin API. The users list has no
 * exact email lookup, so `findUserIdByEmail` filters by substring and
 * matches exactly.
 */
export function supabaseAuthAdmin(
  config: AdminConfig,
  fetchImpl: typeof fetch = fetch,
): AuthAdmin {
  async function call(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    let response: Response;
    try {
      response = await fetchImpl(`${config.url}/auth/v1/admin${path}`, {
        method,
        headers: {
          apikey: config.secretKey,
          Authorization: `Bearer ${config.secretKey}`,
          "Content-Type": "application/json",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
      });
    } catch (error) {
      throw new AuthUnavailableError({ cause: error });
    }
    const text = await response.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      throw new AuthUnavailableError({
        cause: new Error(
          `Supabase Auth admin answered ${response.status} with non-JSON`,
        ),
      });
    }
    return { status: response.status, body: parsed };
  }

  function unexpected(status: number, body: Record<string, unknown>) {
    const code = body.error_code ?? body.code ?? "";
    return new AuthUnavailableError({
      cause: new Error(
        `Supabase Auth admin answered ${status} ${String(code)}`.trim(),
      ),
    });
  }

  return {
    async findUserIdByEmail(email) {
      const wanted = email.toLowerCase();
      for (let page = 1; page <= MAX_PAGES; page++) {
        const { status, body } = await call(
          "GET",
          `/users?filter=${encodeURIComponent(wanted)}&page=${page}&per_page=${PER_PAGE}`,
        );
        if (status !== 200) throw unexpected(status, body);
        const users = (body.users ?? []) as { id: string; email?: string }[];
        const match = users.find(
          (user) => user.email?.toLowerCase() === wanted,
        );
        if (match) return parseUserId(match.id);
        if (users.length < PER_PAGE) return null;
      }
      throw new AuthUnavailableError({
        cause: new Error("Too many accounts match the address"),
      });
    },

    async createConfirmedUser(email, password) {
      const { status, body } = await call("POST", "/users", {
        email,
        password,
        email_confirm: true,
      });
      if (status === 200) return { ok: true, userId: parseUserId(body.id) };
      const code = body.error_code ?? body.code;
      if (code === "email_exists" || code === "user_already_exists") {
        return { ok: false, reason: "account_exists" };
      }
      if (code === "weak_password")
        return { ok: false, reason: "weak_password" };
      throw unexpected(status, body);
    },
  };
}
