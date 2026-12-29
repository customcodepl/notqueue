import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";

import { allOrganizations } from "@/server/use-cases";
import { Button } from "@/ui/button";
import { PageShell } from "@/ui/page-shell";
import { StatusBadge } from "@/ui/surface";
import { Table, Td, Th } from "@/ui/table";
import { TextLink } from "@/ui/text-link";

import { ShellActions } from "../_shell/shell-actions";
import { requireOperator } from "./require-operator";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("platform");
  return { title: t("title") };
}

// The operator's list of organizations (F-PLATFORM-CONSOLE), read through the
// same use case as GET /api/v1/platform/organizations, audited as one read.
export default async function OperatorConsole() {
  const identity = await requireOperator("/platform");
  const organizations = await allOrganizations(identity.userId);
  const t = await getTranslations("platform");

  return (
    <PageShell homeHref="/app" actions={<ShellActions signedIn />}>
      <TextLink href="/app" className="self-start text-body">
        {t("back")}
      </TextLink>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-h1">{t("title")}</h1>
        <Button asChild>
          <Link href="/platform/orgs/new">{t("newOrganization")}</Link>
        </Button>
      </div>
      <section aria-labelledby="organizations" className="flex flex-col gap-4">
        <h2 id="organizations" className="text-h2">
          {t("organizations")}
        </h2>
        {organizations.length === 0 ? (
          <p className="text-body text-muted">{t("noOrganizations")}</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{t("columns.name")}</Th>
                <Th>{t("columns.status")}</Th>
                <Th className="text-right">{t("columns.venues")}</Th>
                <Th className="text-right">{t("columns.members")}</Th>
              </tr>
            </thead>
            <tbody>
              {organizations.map((organization) => (
                <tr key={organization.id}>
                  <Th scope="row">
                    <TextLink href={`/platform/orgs/${organization.id}`}>
                      {organization.name}
                    </TextLink>
                  </Th>
                  <Td>
                    <StatusBadge
                      tone={
                        organization.status === "active" ? "served" : "warning"
                      }
                    >
                      {t("status", { status: organization.status })}
                    </StatusBadge>
                  </Td>
                  <Td className="text-right">{organization.venueCount}</Td>
                  <Td className="text-right">{organization.memberCount}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>
    </PageShell>
  );
}
