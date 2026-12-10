import type { Locale } from "@/core/i18n/locale";

import type {
  AuthProvider,
  EmailLinkType,
  SendLinkResult,
  SessionResult,
} from "../ports/auth-provider";
import type { UserUnitOfWork } from "../ports/user-unit-of-work";
import { normalizeEmail } from "@/core/auth/email";

export interface LinkRequest {
  readonly email: string;
  readonly locale: Locale;
  /** The API callback that completes the link, on the app's own origin. */
  readonly callbackUrl: string;
}

export type SendSignInLink = (request: LinkRequest) => Promise<SendLinkResult>;
export type SendPasswordReset = (
  request: LinkRequest,
) => Promise<SendLinkResult>;
export type CompleteEmailLink = (
  tokenHash: string,
  type: EmailLinkType,
) => Promise<SessionResult>;

/** Emails a sign-in link if the address has an account; the result never says whether it has. */
export function sendSignInLink(deps: {
  provider: AuthProvider;
}): SendSignInLink {
  return (request) =>
    deps.provider.sendSignInLink({
      email: normalizeEmail(request.email),
      locale: request.locale,
      redirectTo: request.callbackUrl,
    });
}

/** Emails a password reset link, with the same no-enumeration rule. */
export function sendPasswordReset(deps: {
  provider: AuthProvider;
}): SendPasswordReset {
  return (request) =>
    deps.provider.sendPasswordReset({
      email: normalizeEmail(request.email),
      locale: request.locale,
      redirectTo: request.callbackUrl,
    });
}

/**
 * Completes a sign-in or reset link into a session, creating the profile on
 * the first sign-in as `signInWithPassword` does.
 */
export function completeEmailLink(deps: {
  provider: AuthProvider;
  users: UserUnitOfWork;
}): CompleteEmailLink {
  return async (tokenHash, type) => {
    const result = await deps.provider.completeEmailLink(tokenHash, type);
    if (result.ok) {
      await deps.users.run(result.session.identity.userId, (ctx) =>
        ctx.profiles.ensure(),
      );
    }
    return result;
  };
}
