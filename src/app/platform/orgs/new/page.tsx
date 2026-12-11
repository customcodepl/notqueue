import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import Link from "next/link";

import { isLocale } from "@/core/i18n/locale";
import { timeZones } from "@/core/tenancy/time-zone";

import { requireOperator } from "../../require-operator";
import { NewOrganizationForm } from "./new-organization-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("platform");
  return { title: t("newTitle") };
}

// Onboarding a tenant (F-PLATFORM-CONSOLE): the organization, its first
// venue and an invitation for its first admin, in one POST to /api/v1.
export default async function NewOrganizationPage() {
  await requireOperator("/platform/orgs/new");
  const t = await getTranslations("platform");
  const requested = await getLocale();
  const locale = isLocale(requested) ? requested : "pl";
  const { platform, errors } = await getMessages();

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 p-4">
      <Link href="/platform">{t("toConsole")}</Link>
      <h1>{t("newTitle")}</h1>
      <NextIntlClientProvider messages={{ platform, errors }}>
        <NewOrganizationForm defaultLocale={locale} timeZones={timeZones()} />
      </NextIntlClientProvider>
    </main>
  );
}
