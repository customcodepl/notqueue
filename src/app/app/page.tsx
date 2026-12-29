import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";

import { hasPermission } from "@/core/authz/permissions";
import { resolveLocalizedText } from "@/core/i18n/localized-text";
import { isLocale } from "@/core/i18n/locale";
import { requireSignedIn } from "@/server/session";
import { myMemberships } from "@/server/use-cases";
import { Button } from "@/ui/button";
import { PageHeader } from "@/ui/page-shell";
import { Card, StatusBadge } from "@/ui/surface";

import { AppShell } from "../_shell/app-shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("staffHome");
  return { title: t("title") };
}

// The signed-in landing page (F-AUTH-RBAC): the user's organizations, role
// and venues, read through the same use case as GET /api/v1/me/memberships.
export default async function SignedInHome() {
  const { identity } = await requireSignedIn("/app");
  const memberships = await myMemberships(identity.userId);
  const t = await getTranslations("staffHome");
  const requested = await getLocale();
  const locale = isLocale(requested) ? requested : "pl";

  return (
    <AppShell section="organizations">
      <PageHeader
        title={t("organizations")}
        description={t("signedInAs", { email: identity.email })}
      />
      {memberships.length === 0 ? (
        <p className="text-small text-muted">{t("noOrganizations")}</p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {memberships.map((membership) => (
            <li key={membership.orgId} className="flex">
              <Card
                aria-labelledby={`org-${membership.orgId}`}
                className="flex-1 gap-3"
              >
                <div className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="flex size-control shrink-0 items-center justify-center rounded-md bg-surface-hover text-label text-fg-secondary"
                  >
                    {membership.orgName.trim().charAt(0).toLocaleUpperCase()}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 id={`org-${membership.orgId}`} className="text-title">
                        {membership.orgName}
                      </h3>
                      {membership.orgStatus === "suspended" && (
                        <StatusBadge tone="warning">
                          {t("suspended")}
                        </StatusBadge>
                      )}
                    </div>
                    <p className="text-small text-muted">
                      {t("role", { role: membership.role })}
                    </p>
                  </div>
                </div>
                {membership.orgStatus === "suspended" && (
                  <p className="text-small text-fg">{t("suspendedHint")}</p>
                )}
                {membership.venues.length === 0 ? (
                  <p className="text-small text-muted">{t("noVenues")}</p>
                ) : (
                  <div className="flex flex-col gap-1">
                    <p className="text-caption font-medium text-muted">
                      {t("venues")}
                    </p>
                    <ul className="flex flex-col gap-1 text-small">
                      {membership.venues.map((venue) => (
                        <li key={venue.venueId}>
                          {resolveLocalizedText(venue.name, {
                            locale,
                            fallback: locale,
                          })}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {membership.orgStatus === "active" &&
                  hasPermission(membership.role, "staff.manage") && (
                    <Button asChild variant="secondary" className="self-start">
                      <Link href={`/app/orgs/${membership.orgId}/invitations`}>
                        {t("invitations")}
                      </Link>
                    </Button>
                  )}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
