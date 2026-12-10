import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import type { UserId } from "@/core/auth/identity";

import { supabaseAuthAdmin } from "./admin";
import { deleteUser } from "./admin-fixtures";
import {
  LOCAL_PUBLISHABLE_KEY,
  LOCAL_SECRET_KEY,
  LOCAL_SUPABASE_URL,
} from "./env";
import { supabaseAuthProvider } from "./supabase-auth";

// The auth admin port (ADR-0038) against the local stack's Supabase Auth.

const config = { url: LOCAL_SUPABASE_URL, secretKey: LOCAL_SECRET_KEY };
const admin = supabaseAuthAdmin(config);
const auth = supabaseAuthProvider({
  url: LOCAL_SUPABASE_URL,
  publishableKey: LOCAL_PUBLISHABLE_KEY,
});

const email = `invitee-${randomUUID().slice(0, 8)}@test.local`;
const created: UserId[] = [];
afterAll(async () => {
  for (const userId of created) await deleteUser(config, userId);
});

describe("Supabase Auth admin on the local stack", () => {
  it("creates a confirmed account that signs in at once, and finds it", async () => {
    expect(await admin.findUserIdByEmail(email)).toBeNull();
    const result = await admin.createConfirmedUser(email, "invitee-1234");
    if (!result.ok) throw new Error(`creating failed: ${result.reason}`);
    created.push(result.userId);

    expect(await admin.findUserIdByEmail(email)).toBe(result.userId);
    const signIn = await auth.signInWithPassword(email, "invitee-1234");
    expect(signIn.ok).toBe(true);
  });

  it("refuses an address that has an account", async () => {
    expect(await admin.createConfirmedUser(email, "invitee-5678")).toEqual({
      ok: false,
      reason: "account_exists",
    });
  });

  it("refuses a password that fails the policy", async () => {
    const other = `weak-${randomUUID().slice(0, 8)}@test.local`;
    expect(await admin.createConfirmedUser(other, "short")).toEqual({
      ok: false,
      reason: "weak_password",
    });
  });
});
