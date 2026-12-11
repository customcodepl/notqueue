import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";

import { allOrganizations } from "@/server/use-cases";

import { requireOperator } from "./require-operator";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("platform");
  return { title: t("title") };
}

// The operator's list of organizations (F-PLATFORM-CONSOLE), read through the
// same use case as GET /api/v1/platform/organizations, audited as one read.
// Unstyled until F-DESIGN-SYSTEM.
export default async function OperatorConsole() {
  const identity = await requireOperator("/platform");
  const organizations = await allOrganizations(identity.userId);
  const t = await getTranslations("platform");

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 p-4">
      <Link href="/app">{t("back")}</Link>
      <h1>{t("title")}</h1>
      <Link href="/platform/orgs/new">{t("newOrganization")}</Link>
      <section aria-labelledby="organizations" className="flex flex-col gap-4">
        <h2 id="organizations">{t("organizations")}</h2>
        {organizations.length === 0 ? (
          <p>{t("noOrganizations")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th scope="col">{t("columns.name")}</th>
                  <th scope="col">{t("columns.status")}</th>
                  <th scope="col">{t("columns.venues")}</th>
                  <th scope="col">{t("columns.members")}</th>
                </tr>
              </thead>
              <tbody>
                {organizations.map((organization) => (
                  <tr key={organization.id}>
                    <th scope="row">
                      <Link href={`/platform/orgs/${organization.id}`}>
                        {organization.name}
                      </Link>
                    </th>
                    <td>{t("status", { status: organization.status })}</td>
                    <td>{organization.venueCount}</td>
                    <td>{organization.memberCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
