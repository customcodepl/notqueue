/**
 * How long a sign-in or reset link works. Mirrors `otp_expiry` (900 s) in
 * Supabase Auth: supabase/config.toml locally, the dashboard when hosted.
 */
export const EMAIL_LINK_VALID_MINUTES = 15;

/** How long the check-email screen waits before offering to resend. */
export const EMAIL_LINK_RESEND_SECONDS = 60;
