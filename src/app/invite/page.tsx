import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import { getAuthContext } from "@/server/session";

import { LocaleSwitcher } from "../locale-switcher";
import { InviteFlow } from "./invite-flow";

// Accepting an invitation (F-AUTH-INVITES). The organization and the token
// are in the link's fragment, which never reaches the server (ADR-0036), so
// the page itself renders only who is signed in; the client does the rest.
// Stage 1 screen, unstyled until F-DESIGN-SYSTEM.

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("invite");
  return { title: t("title"), referrer: "no-referrer" };
}

export default async function InvitePage() {
  const auth = await getAuthContext();
  // Browsers keep the fragment across redirects, so the link survives this.
  if (auth.status === "expired") redirect("/api/v1/auth/refresh?next=/invite");
  const t = await getTranslations("invite");
  const { invite, errors, localeSwitcher } = await getMessages();

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 p-4">
      <h1>{t("title")}</h1>
      <NextIntlClientProvider messages={{ invite, errors }}>
        <InviteFlow
          signedInEmail={
            auth.status === "signed_in" ? auth.identity.email : null
          }
        />
      </NextIntlClientProvider>
      <NextIntlClientProvider messages={{ localeSwitcher }}>
        <LocaleSwitcher />
      </NextIntlClientProvider>
    </main>
  );
}
