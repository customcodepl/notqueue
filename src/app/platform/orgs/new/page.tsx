import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";

import { isLocale } from "@/core/i18n/locale";
import { timeZones } from "@/core/tenancy/time-zone";

import { PageHeader } from "@/ui/page-shell";
import { BackLink } from "@/ui/text-link";

import { AppShell } from "../../../_shell/app-shell";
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
    <AppShell section="console">
      <PageHeader
        back={<BackLink href="/platform">{t("toConsole")}</BackLink>}
        title={t("newTitle")}
        description={t("newDescription")}
      />
      <NextIntlClientProvider messages={{ platform, errors }}>
        <NewOrganizationForm defaultLocale={locale} timeZones={timeZones()} />
      </NextIntlClientProvider>
    </AppShell>
  );
}
