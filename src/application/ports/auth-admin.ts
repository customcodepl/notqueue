import type { UserId } from "@/core/auth/identity";

export type CreateUserResult =
  | { readonly ok: true; readonly userId: UserId }
  | {
      readonly ok: false;
      /** The address already has an account, or the password fails the policy. */
      readonly reason: "account_exists" | "weak_password";
    };

/**
 * Privileged account operations with the auth vendor's secret key
 * (ADR-0038). Only invitations use them; a failing provider throws
 * `AuthUnavailableError`, as `AuthProvider` does.
 */
export interface AuthAdmin {
  /** The account with exactly this (normalized) address, or null. */
  findUserIdByEmail(email: string): Promise<UserId | null>;
  /**
   * Creates an account with a confirmed address and a password. Holding an
   * invitation token proves the address (ADR-0036), so no email is sent.
   */
  createConfirmedUser(
    email: string,
    password: string,
  ): Promise<CreateUserResult>;
}
