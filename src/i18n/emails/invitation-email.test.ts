import { describe, expect, it } from "vitest";

import { LOCALES } from "@/core/i18n/locale";

import { renderInvitationEmail } from "./invitation-email";

const link =
  "https://app.example/invite#o=00000000-0000-4000-8000-00000000000a&t=abc";

describe("renderInvitationEmail", () => {
  it("says who invites, as what, and for how long, in Polish", () => {
    const email = renderInvitationEmail({
      locale: "pl",
      organizationName: "Bistro Ogród",
      role: "staff",
      link,
    });
    expect(email.subject).toBe("Zaproszenie do Bistro Ogród — notqueue");
    expect(email.text).toContain("jako pracownika");
    expect(email.text).toContain("7 dni");
    expect(email.text).toContain(link);
  });

  it("names the admin role in English", () => {
    const email = renderInvitationEmail({
      locale: "en",
      organizationName: "Bistro",
      role: "admin",
      link,
    });
    expect(email.text).toContain("as an administrator");
    expect(email.text).toContain("7 days");
  });

  it("escapes the organization name and the link in the HTML part", () => {
    const email = renderInvitationEmail({
      locale: "en",
      organizationName: `<script>"x"</script>`,
      role: "staff",
      link: `${link}&x="y"`,
    });
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;&quot;x&quot;");
    expect(email.html).toContain("&amp;x=&quot;y&quot;");
    // The text part is plain text, so nothing is escaped there.
    expect(email.text).toContain(`<script>"x"</script>`);
  });

  it.each(LOCALES)("renders every part in %s", (locale) => {
    const email = renderInvitationEmail({
      locale,
      organizationName: "Org",
      role: "staff",
      link,
    });
    expect(email.html).toContain(`lang="${locale}"`);
    for (const part of [email.subject, email.text, email.html]) {
      expect(part).not.toMatch(/invitationEmail\./);
    }
  });
});
