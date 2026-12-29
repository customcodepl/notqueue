import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import {
  ForbiddenError,
  NotAMemberError,
  NotFoundError,
} from "@/application/authz/errors";
import { hasPermission } from "@/core/authz/permissions";
import { isLocale } from "@/core/i18n/locale";
import { resolveLocalizedText } from "@/core/i18n/localized-text";
import { isUuid, parseOrgId } from "@/core/tenancy/ids";
import { requireSignedIn } from "@/server/session";
import { organization, pendingInvitations } from "@/server/use-cases";

import { PageHeader } from "@/ui/page-shell";
import { BackLink } from "@/ui/text-link";

import { AppShell } from "../../../../_shell/app-shell";
import { InvitationsManager } from "./invitations-manager";

// The minimal admin screen for invitations (F-AUTH-INVITES decision 6),
// replaced by F-STAFF-MGMT. Reads through the same use cases as the API;
// changes go through `/api/v1`.

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("invitations");
  return { title: t("title") };
}

export default async function InvitationsPage({
  params,
}: PageProps<"/app/orgs/[orgId]/invitations">) {
  const { orgId: raw } = await params;
  if (!isUuid(raw)) notFound();
  const orgId = parseOrgId(raw);
  const { identity } = await requireSignedIn(`/app/orgs/${orgId}/invitations`);

  let view;
  let pending;
  try {
    view = await organization(identity.userId, orgId);
    if (!hasPermission(view.role, "staff.manage")) notFound();
    pending = await pendingInvitations(identity.userId, orgId);
  } catch (error) {
    if (
      error instanceof NotAMemberError ||
      error instanceof NotFoundError ||
      error instanceof ForbiddenError
    ) {
      notFound();
    }
    throw error;
  }

  const t = await getTranslations("invitations");
  const requested = await getLocale();
  const locale = isLocale(requested) ? requested : "pl";
  const { invitations, errors } = await getMessages();

  return (
    <AppShell section="organizations">
      <PageHeader
        back={<BackLink href="/app">{t("back")}</BackLink>}
        title={t("heading", { organization: view.organization.name })}
        description={t("description")}
      />
      <NextIntlClientProvider messages={{ invitations, errors }}>
        <InvitationsManager
          orgId={orgId}
          defaultLocale={locale}
          venues={view.venues.map((venue) => ({
            venueId: venue.id,
            name:
              resolveLocalizedText(venue.name, { locale, fallback: locale }) ??
              venue.slug,
          }))}
          invitations={pending.invitations.map((invitation) => ({
            invitationId: invitation.invitationId,
            email: invitation.email,
            role: invitation.role,
            venueCount: invitation.venueIds.length,
            expired: invitation.expired,
          }))}
        />
      </NextIntlClientProvider>
    </AppShell>
  );
}
