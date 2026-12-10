import type { Role } from "@/core/authz/role";
import type { Locale } from "@/core/i18n/locale";
import { INVITATION_VALIDITY_DAYS } from "@/core/invitations/invitation";

import { getTranslator } from "../translator";

// The invitation email (ADR-0037), one per locale, with a text and an HTML
// part. Unstyled, as the other Stage 1 screens; styled with the product
// domain (F-RELEASE-READINESS). The organization name is tenant content:
// escaped in the HTML part.

export interface InvitationEmailContent {
  readonly locale: Locale;
  readonly organizationName: string;
  readonly role: Role;
  readonly link: string;
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]!);
}

export function renderInvitationEmail(content: InvitationEmailContent): {
  subject: string;
  text: string;
  html: string;
} {
  const t = getTranslator(content.locale, "invitationEmail");
  const organization = content.organizationName;
  const subject = t("subject", { organization });
  const body = t("body", { organization, role: content.role });
  const validity = t("validity", { days: INVITATION_VALIDITY_DAYS });

  const text = [
    t("greeting"),
    "",
    body,
    "",
    `${t("action")}: ${content.link}`,
    "",
    validity,
    t("ignore"),
  ].join("\n");

  const link = escapeHtml(content.link);
  const html = `<!doctype html>
<html lang="${content.locale}">
<body>
<p>${escapeHtml(t("greeting"))}</p>
<p>${escapeHtml(t("body", { organization, role: content.role }))}</p>
<p><a href="${link}"><strong>${escapeHtml(t("action"))}</strong></a></p>
<p>${escapeHtml(validity)}</p>
<p>${escapeHtml(t("linkFallback"))}<br><a href="${link}">${link}</a></p>
<p>${escapeHtml(t("ignore"))}</p>
</body>
</html>
`;
  return { subject, text, html };
}
