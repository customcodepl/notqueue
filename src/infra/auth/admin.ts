import type { AuthAdmin } from "@/application/ports/auth-admin";
import { AuthUnavailableError } from "@/application/ports/auth-provider";
import { parseUserId, type UserId } from "@/core/auth/identity";

import type { AuthAdminConfig } from "./env";

// Supabase Auth admin calls with the secret key (ADR-0038): the `AuthAdmin`
// adapter for invitations, and helpers for the seed and the tests. Request
// bodies and responses hold email addresses and passwords: nothing here
// logs them.

type AdminConfig = AuthAdminConfig;

const PER_PAGE = 50;
const MAX_PAGES = 20;

async function adminCall(
  config: AdminConfig,
  method: "GET" | "POST" | "PUT",
  path: string,
  body?: unknown,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${config.url}/auth/v1/admin${path}`, {
    method,
    headers: {
      apikey: config.secretKey,
      Authorization: `Bearer ${config.secretKey}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  const text = await response.text();
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as Record<string, unknown>) : {},
  };
}

async function findUserId(
  config: AdminConfig,
  email: string,
): Promise<UserId | null> {
  for (let page = 1; page <= 20; page++) {
    const { status, body } = await adminCall(
      config,
      "GET",
      `/users?page=${page}&per_page=200`,
    );
    if (status !== 200) throw new Error(`Listing users failed (${status})`);
    const users = (body.users ?? []) as { id: string; email?: string }[];
    const match = users.find(
      (user) => user.email?.toLowerCase() === email.toLowerCase(),
    );
    if (match) return parseUserId(match.id);
    if (users.length < 200) return null;
  }
  return null;
}

/**
 * Creates a confirmed email-and-password user, or sets the password of the
 * existing one with that address. Returns the user's ID.
 */
export async function ensureConfirmedUser(
  config: AdminConfig,
  email: string,
  password: string,
): Promise<UserId> {
  const created = await adminCall(config, "POST", "/users", {
    email,
    password,
    email_confirm: true,
  });
  if (created.status === 200) return parseUserId(created.body.id);
  if (created.body.error_code !== "email_exists") {
    throw new Error(`Creating the user failed (${created.status})`);
  }
  const id = await findUserId(config, email);
  if (!id) throw new Error("The user exists but could not be found");
  const updated = await adminCall(config, "PUT", `/users/${id}`, {
    password,
    email_confirm: true,
  });
  if (updated.status !== 200) {
    throw new Error(`Updating the user failed (${updated.status})`);
  }
  return id;
}

/** Deletes a user (and, by cascade, their profile). For tests. */
export async function deleteUser(
  config: AdminConfig,
  userId: UserId,
): Promise<void> {
  const response = await fetch(`${config.url}/auth/v1/admin/users/${userId}`, {
    method: "DELETE",
    headers: {
      apikey: config.secretKey,
      Authorization: `Bearer ${config.secretKey}`,
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok && response.status !== 404) {
    throw new Error(`Deleting the user failed (${response.status})`);
  }
}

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
