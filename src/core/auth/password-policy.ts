/** The password rule shared by the API and the UI hint (F-AUTH-LOGIN decision 7). */
export const PASSWORD_MIN_LENGTH = 10;

/** Supabase Auth hashes with bcrypt, which ignores bytes beyond 72. */
export const PASSWORD_MAX_BYTES = 72;

export type PasswordProblem =
  "too_short" | "too_long" | "needs_letter_and_digit";

/** Returns what is wrong with a new password, or null when it is acceptable. */
export function checkPassword(password: string): PasswordProblem | null {
  if ([...password].length < PASSWORD_MIN_LENGTH) return "too_short";
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
    return "too_long";
  }
  if (!/\p{L}/u.test(password) || !/\p{Nd}/u.test(password)) {
    return "needs_letter_and_digit";
  }
  return null;
}
