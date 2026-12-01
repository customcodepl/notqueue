import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";

import { CheckEmail } from "./check-email";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("checkEmail");
  return { title: t("title") };
}

export default async function CheckEmailPage({
  searchParams,
}: PageProps<"/login/check-email">) {
  const { kind } = await searchParams;
  const t = await getTranslations("checkEmail");
  const { checkEmail, errors } = await getMessages();

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 p-4">
      <h1>{t("title")}</h1>
      <NextIntlClientProvider messages={{ checkEmail, errors }}>
        <CheckEmail kind={kind === "reset" ? "reset" : "link"} />
      </NextIntlClientProvider>
    </main>
  );
}
