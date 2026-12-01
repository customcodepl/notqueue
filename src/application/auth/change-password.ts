import {
  checkPassword,
  type PasswordProblem,
} from "@/core/auth/password-policy";

import type { AuthProvider } from "../ports/auth-provider";

export type ChangePasswordResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: "weak_password" | "session_expired";
      /** Which rule failed, when our policy caught it. */
      readonly problem?: PasswordProblem;
    };

export type ChangePassword = (
  accessToken: string,
  password: string,
) => Promise<ChangePasswordResult>;

/**
 * Sets a new password for the signed-in user. Our policy runs first
 * (F-AUTH-LOGIN decision 7); Supabase Auth checks its own as well.
 */
export function changePassword(deps: {
  provider: AuthProvider;
}): ChangePassword {
  return async (accessToken, password) => {
    const problem = checkPassword(password);
    if (problem) return { ok: false, reason: "weak_password", problem };
    return deps.provider.updatePassword(accessToken, password);
  };
}
