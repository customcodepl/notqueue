import { parseUserId, type UserId } from "@/core/auth/identity";

import type { AuthAdminConfig } from "./env";

// Supabase Auth admin helpers for the seed, the E2E setup and the tests only:
// they reset passwords and delete users. The request path may not import this
// file (dependency-cruiser), so the runtime use of the secret key stays the
// narrow `AuthAdmin` port in `admin.ts` (ADR-0038).

type AdminConfig = AuthAdminConfig;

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
