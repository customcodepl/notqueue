// SMTP settings for the app's own emails (ADR-0037), read and validated only
// here. Error messages name the variable but never print its value.

/** The local stack's Mailpit (`supabase/config.toml`, `smtp_port`); its inbox is on port 54324. */
export const LOCAL_SMTP_URL = "smtp://127.0.0.1:54325";
export const LOCAL_EMAIL_FROM = "notqueue <no-reply@notqueue.local>";

type Env = Record<string, string | undefined>;

export interface EmailConfig {
  /** `smtp://` (STARTTLS) or `smtps://` with credentials, e.g. Brevo's relay. Secret. */
  readonly smtpUrl: string;
  /** The sender, e.g. `notqueue <no-reply@example.com>`. */
  readonly from: string;
}

/**
 * The SMTP settings, or null where sending isn't configured: on Vercel
 * without `SMTP_URL` (production until the product domain, ADR-0031), so
 * nothing ever falls back to the local stack there. Elsewhere (local, CI) a
 * missing value means the local stack's Mailpit.
 */
export function readEmailConfig(env: Env = process.env): EmailConfig | null {
  const onVercel = Boolean(env.VERCEL);
  const smtpUrl = env.SMTP_URL || (onVercel ? "" : LOCAL_SMTP_URL);
  if (!smtpUrl) return null;
  let url: URL;
  try {
    url = new URL(smtpUrl);
  } catch {
    throw new Error("SMTP_URL must be an smtp:// or smtps:// URL.");
  }
  if (url.protocol !== "smtp:" && url.protocol !== "smtps:") {
    throw new Error("SMTP_URL must be an smtp:// or smtps:// URL.");
  }
  if (onVercel && url.protocol === "smtp:" && !url.username) {
    throw new Error("SMTP_URL needs credentials on Vercel.");
  }
  const from = env.EMAIL_FROM || (env.SMTP_URL ? "" : LOCAL_EMAIL_FROM);
  if (!from) throw new Error("EMAIL_FROM is not set. See .env.example.");
  return { smtpUrl, from };
}
