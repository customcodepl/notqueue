import { normalizeEmail } from "@/core/auth/email";

import type { AuthProvider, SignInResult } from "../ports/auth-provider";
import type { UserUnitOfWork } from "../ports/user-unit-of-work";

export type SignInWithPassword = (
  email: string,
  password: string,
) => Promise<SignInResult>;

/**
 * Signs a staff member in and makes sure their profile exists (created on
 * the first successful sign-in, F-AUTH-LOGIN).
 */
export function signInWithPassword(deps: {
  provider: AuthProvider;
  users: UserUnitOfWork;
}): SignInWithPassword {
  return async (email, password) => {
    const result = await deps.provider.signInWithPassword(
      normalizeEmail(email),
      password,
    );
    if (result.ok) {
      await deps.users.run(result.session.identity.userId, (ctx) =>
        ctx.profiles.ensure(),
      );
    }
    return result;
  };
}
