import type { AuthIdentity } from "@/core/auth/identity";
import type { Locale } from "@/core/i18n/locale";

/** Tokens of a signed-in session (ADR-0029). The API keeps them in HttpOnly cookies. */
export interface AuthSession {
  readonly accessToken: string;
  readonly refreshToken: string;
  /** When the access token expires. */
  readonly expiresAt: Date;
  readonly identity: AuthIdentity;
}

/** The kinds of email link the API completes. */
export type EmailLinkType = "magiclink" | "recovery";

export type SignInResult =
  | { readonly ok: true; readonly session: AuthSession }
  | {
      readonly ok: false;
      readonly reason:
        "invalid_credentials" | "email_not_confirmed" | "rate_limited";
    };

export type SendLinkResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "rate_limited" };

export type SessionResult =
  | { readonly ok: true; readonly session: AuthSession }
  | {
      readonly ok: false;
      readonly reason: "link_invalid" | "session_expired" | "rate_limited";
    };

export type UpdatePasswordResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: "weak_password" | "session_expired";
    };

export interface SendLinkRequest {
  readonly email: string;
  readonly locale: Locale;
  /** Absolute URL of the API callback that completes the link. */
  readonly redirectTo: string;
}

/**
 * The auth vendor behind the API (Supabase Auth). Expected outcomes are
 * results; an unreachable or failing provider throws `AuthUnavailableError`.
 */
export interface AuthProvider {
  signInWithPassword(email: string, password: string): Promise<SignInResult>;
  /** Sends a sign-in link only if the address has an account; the result never says which. */
  sendSignInLink(request: SendLinkRequest): Promise<SendLinkResult>;
  sendPasswordReset(request: SendLinkRequest): Promise<SendLinkResult>;
  completeEmailLink(
    tokenHash: string,
    type: EmailLinkType,
  ): Promise<SessionResult>;
  refresh(refreshToken: string): Promise<SessionResult>;
  /** Revokes the session's refresh token. */
  signOut(accessToken: string): Promise<void>;
  updatePassword(
    accessToken: string,
    password: string,
  ): Promise<UpdatePasswordResult>;
}

/** Verifies an access token locally (ADR-0029); null when it isn't valid now. */
export interface AccessTokenVerifier {
  verify(accessToken: string): Promise<AuthIdentity | null>;
}

/** The auth provider failed or couldn't be reached; the API answers 503 `auth_unavailable`. */
export class AuthUnavailableError extends Error {
  constructor(options?: { cause?: unknown }) {
    super("Auth provider unavailable", options);
    this.name = "AuthUnavailableError";
  }
}
