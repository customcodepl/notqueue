import { decodeJwt } from "jose";

import {
  AuthUnavailableError,
  type AuthProvider,
  type AuthSession,
  type SessionResult,
} from "@/application/ports/auth-provider";
import { parseUserId } from "@/core/auth/identity";

import type { AuthConfig } from "./env";

// The Supabase Auth (GoTrue) REST API, called server-side with plain fetch
// (ADR-0029). The API is stateless: every call gets the tokens it needs, so
// no SDK keeps a session. Request bodies and responses hold email addresses
// and tokens: nothing here logs them.

const TIMEOUT_MS = 5000;

interface GoTrueResponse {
  readonly status: number;
  readonly body: Record<string, unknown>;
}

/** GoTrue's machine-readable error code (`error_code`, older versions `code`). */
function errorCode(response: GoTrueResponse): string | undefined {
  const code = response.body.error_code ?? response.body.error;
  return typeof code === "string" ? code : undefined;
}

function toSession(body: Record<string, unknown>): AuthSession {
  const accessToken = body.access_token;
  const refreshToken = body.refresh_token;
  const expiresAt = body.expires_at;
  const user = body.user as { id?: unknown; email?: unknown } | undefined;
  if (
    typeof accessToken !== "string" ||
    typeof refreshToken !== "string" ||
    typeof expiresAt !== "number" ||
    typeof user?.email !== "string"
  ) {
    throw new AuthUnavailableError({
      cause: new Error("Unexpected session shape from Supabase Auth"),
    });
  }
  // Straight from the provider over TLS; the verifier checks it on use.
  const { session_id: sessionId } = decodeJwt(accessToken);
  if (typeof sessionId !== "string") {
    throw new AuthUnavailableError({
      cause: new Error("Access token without session_id"),
    });
  }
  return {
    accessToken,
    refreshToken,
    expiresAt: new Date(expiresAt * 1000),
    identity: { userId: parseUserId(user.id), email: user.email, sessionId },
  };
}

export function supabaseAuthProvider(
  config: AuthConfig,
  fetchImpl: typeof fetch = fetch,
): AuthProvider {
  const base = `${config.url}/auth/v1`;

  async function call(
    method: "GET" | "POST" | "PUT",
    path: string,
    options: { body?: unknown; bearer?: string } = {},
  ): Promise<GoTrueResponse> {
    let response: Response;
    try {
      response = await fetchImpl(`${base}${path}`, {
        method,
        headers: {
          apikey: config.publishableKey,
          "Content-Type": "application/json",
          ...(options.bearer
            ? { Authorization: `Bearer ${options.bearer}` }
            : {}),
        },
        body:
          options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
    } catch (error) {
      throw new AuthUnavailableError({ cause: error });
    }
    if (response.status >= 500) {
      throw new AuthUnavailableError({
        cause: new Error(`Supabase Auth answered ${response.status}`),
      });
    }
    const text = await response.text();
    let body: Record<string, unknown> = {};
    if (text) {
      try {
        body = JSON.parse(text) as Record<string, unknown>;
      } catch {
        throw new AuthUnavailableError({
          cause: new Error("Supabase Auth answered with non-JSON"),
        });
      }
    }
    return { status: response.status, body };
  }

  const rateLimited = (response: GoTrueResponse) =>
    response.status === 429 || errorCode(response)?.startsWith("over_");

  function unexpected(response: GoTrueResponse): AuthUnavailableError {
    return new AuthUnavailableError({
      cause: new Error(
        `Supabase Auth answered ${response.status} ${errorCode(response) ?? ""}`.trim(),
      ),
    });
  }

  function redirectQuery(redirectTo: string): string {
    return `?redirect_to=${encodeURIComponent(redirectTo)}`;
  }

  async function sessionCall(
    path: string,
    body: unknown,
    failure: "link_invalid" | "session_expired",
  ): Promise<SessionResult> {
    const response = await call("POST", path, { body });
    if (response.status === 200) {
      return { ok: true, session: toSession(response.body) };
    }
    if (rateLimited(response)) return { ok: false, reason: "rate_limited" };
    if ([400, 401, 403, 404, 422].includes(response.status)) {
      return { ok: false, reason: failure };
    }
    throw unexpected(response);
  }

  return {
    async signInWithPassword(email, password) {
      const response = await call("POST", "/token?grant_type=password", {
        body: { email, password },
      });
      if (response.status === 200) {
        return { ok: true, session: toSession(response.body) };
      }
      if (rateLimited(response)) return { ok: false, reason: "rate_limited" };
      const code = errorCode(response);
      if (code === "email_not_confirmed") {
        return { ok: false, reason: "email_not_confirmed" };
      }
      if (response.status === 400) {
        return { ok: false, reason: "invalid_credentials" };
      }
      throw unexpected(response);
    },

    async sendSignInLink({ email, redirectTo }) {
      const response = await call("POST", `/otp${redirectQuery(redirectTo)}`, {
        body: { email, create_user: false },
      });
      if (response.status === 200) return { ok: true };
      if (rateLimited(response)) return { ok: false, reason: "rate_limited" };
      // No account (sign-ups are off): answer as if sent, so the response
      // never tells whether an address has an account.
      if (
        ["otp_disabled", "user_not_found"].includes(errorCode(response) ?? "")
      ) {
        return { ok: true };
      }
      throw unexpected(response);
    },

    async sendPasswordReset({ email, redirectTo }) {
      const response = await call(
        "POST",
        `/recover${redirectQuery(redirectTo)}`,
        { body: { email } },
      );
      if (response.status === 200) return { ok: true };
      if (rateLimited(response)) return { ok: false, reason: "rate_limited" };
      if (errorCode(response) === "user_not_found") return { ok: true };
      throw unexpected(response);
    },

    completeEmailLink(tokenHash, type) {
      return sessionCall(
        "/verify",
        { type, token_hash: tokenHash },
        "link_invalid",
      );
    },

    refresh(refreshToken) {
      return sessionCall(
        "/token?grant_type=refresh_token",
        { refresh_token: refreshToken },
        "session_expired",
      );
    },

    async signOut(accessToken) {
      const response = await call("POST", "/logout?scope=local", {
        bearer: accessToken,
      });
      // 401/403/404: the session is already gone, which is the goal.
      if (response.status < 300 || [401, 403, 404].includes(response.status)) {
        return;
      }
      throw unexpected(response);
    },

    async updatePassword(accessToken, password) {
      const response = await call("PUT", "/user", {
        bearer: accessToken,
        body: { password },
      });
      if (response.status === 200) return { ok: true };
      const code = errorCode(response);
      if (code === "weak_password" || code === "same_password") {
        return { ok: false, reason: "weak_password" };
      }
      if ([401, 403].includes(response.status)) {
        return { ok: false, reason: "session_expired" };
      }
      throw unexpected(response);
    },
  };
}
