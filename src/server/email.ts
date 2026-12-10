import {
  EmailUnavailableError,
  type EmailSender,
} from "@/application/ports/email-sender";
import type { InvitationMailer } from "@/application/ports/invitation-mailer";
import { renderInvitationEmail } from "@/i18n/emails/invitation-email";
import { readEmailConfig } from "@/infra/email/env";
import { smtpEmailSender } from "@/infra/email/smtp-email-sender";

// The app's own emails (ADR-0037): templates from i18n, sent over SMTP.
// Built on first use, so importing the composition root reads no
// environment variables; a misconfiguration fails the send, not the app.

let sender: EmailSender | null = null;

function getSender(): EmailSender {
  if (!sender) {
    try {
      sender = smtpEmailSender(readEmailConfig());
    } catch (error) {
      throw new EmailUnavailableError({ cause: error });
    }
  }
  return sender;
}

export const invitationMailer: InvitationMailer = {
  send: async ({ to, ...content }) =>
    getSender().send({ to, ...renderInvitationEmail(content) }),
};
