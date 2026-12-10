import nodemailer from "nodemailer";

import {
  EmailUnavailableError,
  type EmailSender,
} from "@/application/ports/email-sender";

import type { EmailConfig } from "./env";

// The app's own emails over SMTP (ADR-0037): Brevo's relay hosted, Mailpit
// locally. Messages hold addresses and links with tokens: nothing here logs
// them, and errors keep only the SMTP response code.

const TIMEOUT_MS = 10_000;

/** A sender over SMTP; with `config` null, every send fails as unavailable. */
export function smtpEmailSender(config: EmailConfig | null): EmailSender {
  if (!config) {
    return {
      send: () =>
        Promise.reject(
          new EmailUnavailableError({
            cause: new Error("SMTP not configured"),
          }),
        ),
    };
  }
  const transport = nodemailer.createTransport({
    url: config.smtpUrl,
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
  });
  return {
    async send(message) {
      try {
        await transport.sendMail({ from: config.from, ...message });
      } catch (error) {
        const code =
          typeof error === "object" && error !== null && "responseCode" in error
            ? String(error.responseCode)
            : "no response";
        throw new EmailUnavailableError({
          cause: new Error(`SMTP send failed (${code})`),
        });
      }
    },
  };
}
