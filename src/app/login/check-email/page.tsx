import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";

import { Card } from "@/ui/surface";

import { AppShell } from "../../_shell/app-shell";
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
    <AppShell width="narrow" tone="subtle">
      <Card className="shadow-sm">
        <h1 className="text-h1">{t("title")}</h1>
        <NextIntlClientProvider messages={{ checkEmail, errors }}>
          <CheckEmail kind={kind === "reset" ? "reset" : "link"} />
        </NextIntlClientProvider>
      </Card>
    </AppShell>
  );
}
