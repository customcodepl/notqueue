import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { NotFoundError } from "@/application/authz/errors";
import { NotAPlatformAdminError } from "@/application/platform/errors";
import { isLocale } from "@/core/i18n/locale";
import { resolveLocalizedText } from "@/core/i18n/localized-text";
import { timeZones } from "@/core/tenancy/time-zone";
import { isUuid, parseOrgId } from "@/core/tenancy/ids";
import { organizationDetails } from "@/server/use-cases";
import { PageShell } from "@/ui/page-shell";
import { StatusBadge } from "@/ui/surface";
import { TextLink } from "@/ui/text-link";

import { ShellActions } from "../../../_shell/shell-actions";
import { requireOperator } from "../../require-operator";
import { OrganizationManager } from "./organization-manager";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("platform");
  return { title: t("title") };
}

// One organization as the operator manages it (F-PLATFORM-CONSOLE): read
// through the same use case as GET /api/v1/platform/organizations/{orgId},
// audited as a view; changes go through `/api/v1`.
export default async function OrganizationPage({
  params,
}: PageProps<"/platform/orgs/[orgId]">) {
  const { orgId: raw } = await params;
  if (!isUuid(raw)) notFound();
  const orgId = parseOrgId(raw);
  const identity = await requireOperator(`/platform/orgs/${orgId}`);

  let details;
  try {
    details = await organizationDetails(identity.userId, orgId);
  } catch (error) {
    if (
      error instanceof NotFoundError ||
      error instanceof NotAPlatformAdminError
    ) {
      notFound();
    }
    throw error;
  }

  const t = await getTranslations("platform");
  const requested = await getLocale();
  const locale = isLocale(requested) ? requested : "pl";
  const { platform, errors } = await getMessages();
  const { organization } = details;

  return (
    <PageShell homeHref="/app" actions={<ShellActions signedIn />}>
      <TextLink href="/platform" className="self-start text-body">
        {t("toConsole")}
      </TextLink>
      <div className="flex flex-col gap-2">
        <h1 className="text-h1 break-words">{organization.name}</h1>
        <p className="flex flex-wrap items-center gap-2 text-body text-muted">
          <StatusBadge
            tone={organization.status === "active" ? "served" : "warning"}
          >
            {t("status", { status: organization.status })}
          </StatusBadge>
          {t("membersCount", { count: details.memberCount })}
        </p>
      </div>
      <NextIntlClientProvider messages={{ platform, errors }}>
        <OrganizationManager
          orgId={orgId}
          status={organization.status}
          retentionDays={organization.retentionDays}
          defaultLocale={locale}
          timeZones={timeZones()}
          venues={details.venues.map((venue) => ({
            venueId: venue.id,
            slug: venue.slug,
            name:
              resolveLocalizedText(venue.name, {
                locale,
                fallback: venue.settings.defaultLocale,
              }) ?? venue.slug,
            timezone: venue.settings.timezone,
            status: venue.status,
          }))}
          invitations={details.invitations.map((invitation) => ({
            invitationId: invitation.invitationId,
            email: invitation.email,
            expired: invitation.expired,
          }))}
        />
      </NextIntlClientProvider>
    </PageShell>
  );
}
