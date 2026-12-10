/** One email, rendered (ADR-0037). The address and body are PII: never log them. */
export interface EmailMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

/** Sends the app's own emails (ADR-0037); an unreachable or failing server throws `EmailUnavailableError`. */
export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}

/** Email couldn't be sent, or sending isn't configured; the API answers 503 `email_unavailable`. */
export class EmailUnavailableError extends Error {
  constructor(options?: { cause?: unknown }) {
    super("Email unavailable", options);
    this.name = "EmailUnavailableError";
  }
}
