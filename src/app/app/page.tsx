import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import Link from "next/link";

import { hasPermission } from "@/core/authz/permissions";
import { resolveLocalizedText } from "@/core/i18n/localized-text";
import { isLocale } from "@/core/i18n/locale";
import { requireSignedIn } from "@/server/session";
import { myMemberships, operatorCheck } from "@/server/use-cases";

import { SignOutButton } from "./sign-out-button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("staffHome");
  return { title: t("title") };
}

// The signed-in landing page (F-AUTH-RBAC): the user's organizations, role
// and venues, read through the same use case as GET /api/v1/me/memberships.
// Unstyled until F-DESIGN-SYSTEM restyles Stage 1 screens.
export default async function SignedInHome() {
  const { identity } = await requireSignedIn("/app");
  const [memberships, operator] = await Promise.all([
    myMemberships(identity.userId),
    operatorCheck(identity.userId),
  ]);
  const t = await getTranslations("staffHome");
  const requested = await getLocale();
  const locale = isLocale(requested) ? requested : "pl";
  const { staffHome, errors } = await getMessages();

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 p-4">
      <h1>{t("signedInAs", { email: identity.email })}</h1>
      {operator && <Link href="/platform">{t("operatorConsole")}</Link>}
      <section aria-labelledby="organizations" className="flex flex-col gap-4">
        <h2 id="organizations">{t("organizations")}</h2>
        {memberships.length === 0 ? (
          <p>{t("noOrganizations")}</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {memberships.map((membership) => (
              <li key={membership.orgId} className="flex flex-col gap-1">
                <h3>
                  {membership.orgName}
                  {membership.orgStatus === "suspended" &&
                    ` · ${t("suspended")}`}
                </h3>
                <p>{t("role", { role: membership.role })}</p>
                {membership.orgStatus === "suspended" && (
                  <p>{t("suspendedHint")}</p>
                )}
                {membership.orgStatus === "active" &&
                  hasPermission(membership.role, "staff.manage") && (
                    <Link href={`/app/orgs/${membership.orgId}/invitations`}>
                      {t("invitations")}
                    </Link>
                  )}
                {membership.venues.length === 0 ? (
                  <p>{t("noVenues")}</p>
                ) : (
                  <>
                    <p>{t("venues")}</p>
                    <ul className="list-disc pl-6">
                      {membership.venues.map((venue) => (
                        <li key={venue.venueId}>
                          {resolveLocalizedText(venue.name, {
                            locale,
                            fallback: locale,
                          })}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <Link href="/account/password">{t("changePassword")}</Link>
      <NextIntlClientProvider messages={{ staffHome, errors }}>
        <SignOutButton />
      </NextIntlClientProvider>
    </main>
  );
}
