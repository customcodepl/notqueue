import { z } from "zod";

// Supabase Auth settings are read and validated only here. Error messages
// name the variable but never print its value.

/**
 * The local stack (`pnpm db:start`). Its keys are the CLI's fixed, public
 * development keys.
 */
export const LOCAL_SUPABASE_URL = "http://127.0.0.1:54321";
export const LOCAL_PUBLISHABLE_KEY =
  "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH";
export const LOCAL_SECRET_KEY = "sb_secret_N7UND0UgjKTVK-Uodkm0Hg_xSvEMPvz";

type Env = Record<string, string | undefined>;

export interface AuthConfig {
  /** The project URL, e.g. https://<ref>.supabase.co, without a trailing slash. */
  readonly url: string;
  /** Public; sent as `apikey`, server-side only (ADR-0029). */
  readonly publishableKey: string;
}

const httpUrl = z
  .string()
  .min(1)
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" || url.hostname === "127.0.0.1";
    } catch {
      return false;
    }
  });

/** Outside CI and Vercel, a missing value falls back to the local stack. */
function local(env: Env): boolean {
  return !env.CI && !env.VERCEL;
}

export function readAuthConfig(env: Env = process.env): AuthConfig {
  const url = env.SUPABASE_URL || (local(env) ? LOCAL_SUPABASE_URL : "");
  const publishableKey =
    env.SUPABASE_PUBLISHABLE_KEY || (local(env) ? LOCAL_PUBLISHABLE_KEY : "");
  if (!url) throw new Error("SUPABASE_URL is not set. See .env.example.");
  if (!httpUrl.safeParse(url).success) {
    throw new Error(
      "SUPABASE_URL must be an https:// URL (or the local stack).",
    );
  }
  if (!publishableKey) {
    throw new Error("SUPABASE_PUBLISHABLE_KEY is not set. See .env.example.");
  }
  return { url: url.replace(/\/+$/, ""), publishableKey };
}

export interface AuthAdminConfig {
  readonly url: string;
  /** Secret: bypasses every rule on the auth schema (ADR-0038). Never log it. */
  readonly secretKey: string;
}

/**
 * A Supabase secret API key. Checked when the key is first used, so a
 * publishable key or a pasted-in quote fails with a clear message instead of
 * a 401 from Supabase Auth (seen as `auth_unavailable`).
 */
const SECRET_KEY_FORMAT = /^sb_secret_[A-Za-z0-9_-]+$/;

/**
 * The secret key for the auth admin port (ADR-0038), with the project URL.
 * The local stack's key is the fallback only when the URL is the local stack,
 * so a hosted project without a key fails here, not with a 401 at runtime.
 */
export function readAuthAdminConfig(env: Env = process.env): AuthAdminConfig {
  const { url } = readAuthConfig(env);
  const secretKey =
    env.SUPABASE_SECRET_KEY ||
    (local(env) && url === LOCAL_SUPABASE_URL ? LOCAL_SECRET_KEY : "");
  if (!secretKey) {
    throw new Error("SUPABASE_SECRET_KEY is not set. See .env.example.");
  }
  if (secretKey.startsWith("sb_publishable_")) {
    throw new Error(
      "SUPABASE_SECRET_KEY holds the publishable key: set the project's secret key (sb_secret_…).",
    );
  }
  if (!SECRET_KEY_FORMAT.test(secretKey)) {
    throw new Error(
      "SUPABASE_SECRET_KEY must be a Supabase secret key (sb_secret_…), without quotes, spaces or line breaks.",
    );
  }
  return { url, secretKey };
}
