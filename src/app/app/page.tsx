import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import Link from "next/link";

import { requireSignedIn } from "@/server/session";

import { SignOutButton } from "./sign-out-button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("staffHome");
  return { title: t("title") };
}

// Placeholder landing page; F-AUTH-RBAC and later features replace it.
export default async function SignedInHome() {
  const { identity } = await requireSignedIn("/app");
  const t = await getTranslations("staffHome");
  const { staffHome, errors } = await getMessages();

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 p-4">
      <h1>{t("signedInAs", { email: identity.email })}</h1>
      <Link href="/account/password">{t("changePassword")}</Link>
      <NextIntlClientProvider messages={{ staffHome, errors }}>
        <SignOutButton />
      </NextIntlClientProvider>
    </main>
  );
}
