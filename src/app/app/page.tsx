import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";

import { hasPermission } from "@/core/authz/permissions";
import { resolveLocalizedText } from "@/core/i18n/localized-text";
import { isLocale } from "@/core/i18n/locale";
import { requireSignedIn } from "@/server/session";
import { myMemberships, operatorCheck } from "@/server/use-cases";
import { Button } from "@/ui/button";
import { PageShell } from "@/ui/page-shell";
import { Card, StatusBadge } from "@/ui/surface";
import { TextLink } from "@/ui/text-link";

import { ShellActions } from "../_shell/shell-actions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("staffHome");
  return { title: t("title") };
}

// The signed-in landing page (F-AUTH-RBAC): the user's organizations, role
// and venues, read through the same use case as GET /api/v1/me/memberships.
export default async function SignedInHome() {
  const { identity } = await requireSignedIn("/app");
  const [memberships, operator] = await Promise.all([
    myMemberships(identity.userId),
    operatorCheck(identity.userId),
  ]);
  const t = await getTranslations("staffHome");
  const requested = await getLocale();
  const locale = isLocale(requested) ? requested : "pl";

  return (
    <PageShell homeHref="/app" actions={<ShellActions signedIn />}>
      <div className="flex flex-col gap-2">
        <h1 className="text-h1 break-words">
          {t("signedInAs", { email: identity.email })}
        </h1>
        <TextLink href="/account/password" className="self-start text-body">
          {t("changePassword")}
        </TextLink>
      </div>
      {operator && (
        <Button asChild variant="secondary" className="self-start">
          <Link href="/platform">{t("operatorConsole")}</Link>
        </Button>
      )}
      <section aria-labelledby="organizations" className="flex flex-col gap-4">
        <h2 id="organizations" className="text-h2">
          {t("organizations")}
        </h2>
        {memberships.length === 0 ? (
          <p className="text-body text-muted">{t("noOrganizations")}</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {memberships.map((membership) => (
              <li key={membership.orgId} className="flex">
                <Card className="flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-title">{membership.orgName}</h3>
                    {membership.orgStatus === "suspended" && (
                      <StatusBadge tone="warning">{t("suspended")}</StatusBadge>
                    )}
                  </div>
                  <p className="text-body text-muted">
                    {t("role", { role: membership.role })}
                  </p>
                  {membership.orgStatus === "suspended" && (
                    <p className="text-body text-fg">{t("suspendedHint")}</p>
                  )}
                  {membership.venues.length === 0 ? (
                    <p className="text-body text-muted">{t("noVenues")}</p>
                  ) : (
                    <div className="flex flex-col gap-1">
                      <p className="text-body-strong">{t("venues")}</p>
                      <ul className="list-disc pl-6 text-body">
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
                      <TextLink
                        href={`/app/orgs/${membership.orgId}/invitations`}
                        className="self-start text-body"
                      >
                        {t("invitations")}
                      </TextLink>
                    )}
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
    </PageShell>
  );
}
