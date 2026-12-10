import type { Role } from "@/core/authz/role";
import type { Locale } from "@/core/i18n/locale";

/** What an invitation email says; rendered per locale by the composition root's mailer. */
export interface InvitationEmail {
  /** PII. */
  readonly to: string;
  readonly locale: Locale;
  readonly organizationName: string;
  readonly role: Role;
  /** The absolute link with the token in its fragment (ADR-0036). A secret. */
  readonly link: string;
}

/** Sends invitation emails (ADR-0037); failures throw `EmailUnavailableError`. */
export interface InvitationMailer {
  send(email: InvitationEmail): Promise<void>;
}
