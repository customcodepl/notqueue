import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import { sanitizeNextPath } from "@/core/auth/next-path";
import { getAuthContext } from "@/server/session";

import { LocaleSwitcher } from "../locale-switcher";
import { LoginForm } from "./login-form";

// Stage 1 screen, unstyled until F-DESIGN-SYSTEM (F-AUTH-LOGIN plan).

const SIGNED_IN_PATH = "/app";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("login");
  return { title: t("title") };
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next, error } = await searchParams;
  const nextPath = sanitizeNextPath(next, SIGNED_IN_PATH);
  if ((await getAuthContext()).status === "signed_in") redirect(nextPath);

  const t = await getTranslations("login");
  const { login, errors, localeSwitcher } = await getMessages();

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 p-4">
      <h1>{t("title")}</h1>
      <NextIntlClientProvider messages={{ login, errors }}>
        <LoginForm
          nextPath={nextPath}
          linkError={
            error === "link_invalid" || error === "rate_limited" ? error : null
          }
        />
      </NextIntlClientProvider>
      <NextIntlClientProvider messages={{ localeSwitcher }}>
        <LocaleSwitcher />
      </NextIntlClientProvider>
    </main>
  );
}
