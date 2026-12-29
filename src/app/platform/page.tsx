import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ChevronRight, Plus } from "lucide-react";
import Link from "next/link";

import { allOrganizations } from "@/server/use-cases";
import { Button } from "@/ui/button";
import { Icon } from "@/ui/icon";
import { PageHeader } from "@/ui/page-shell";
import { StatusBadge } from "@/ui/surface";
import { Table, Td, Th } from "@/ui/table";
import { TextLink } from "@/ui/text-link";

import { AppShell } from "../_shell/app-shell";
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
    <AppShell section="console">
      <PageHeader
        eyebrow={t("title")}
        title={t("organizations")}
        description={t("consoleDescription")}
        actions={
          <Button asChild>
            <Link href="/platform/orgs/new">
              <Icon icon={Plus} size="small" />
              {t("newOrganization")}
            </Link>
          </Button>
        }
      />
      {organizations.length === 0 ? (
        <p className="text-small text-muted">{t("noOrganizations")}</p>
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface shadow-xs md:hidden">
            {organizations.map((organization) => (
              <li key={organization.id}>
                <Link
                  href={`/platform/orgs/${organization.id}`}
                  className="flex min-h-touch items-center gap-3 px-4 py-3 transition-colors duration-150 ease-out hover:bg-surface-hover active:bg-surface-active"
                >
                  <Initial name={organization.name} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-label text-fg">
                      {organization.name}
                    </span>
                    <span className="text-caption text-muted">
                      {t("venuesCount", { count: organization.venueCount })}
                      {" · "}
                      {t("membersCount", { count: organization.memberCount })}
                    </span>
                  </span>
                  <OrganizationStatus status={organization.status} />
                  <Icon
                    icon={ChevronRight}
                    size="small"
                    className="text-muted"
                  />
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden md:block">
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
                      <span className="flex items-center gap-3">
                        <Initial name={organization.name} />
                        <TextLink href={`/platform/orgs/${organization.id}`}>
                          {organization.name}
                        </TextLink>
                      </span>
                    </Th>
                    <Td>
                      <OrganizationStatus status={organization.status} />
                    </Td>
                    <Td className="text-right">{organization.venueCount}</Td>
                    <Td className="text-right">{organization.memberCount}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        </>
      )}
    </AppShell>
  );
}

/** The organization's first letter in a square, to scan the list by. */
function Initial({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-control shrink-0 items-center justify-center rounded-md bg-surface-hover text-label text-fg-secondary"
    >
      {name.trim().charAt(0).toLocaleUpperCase()}
    </span>
  );
}

async function OrganizationStatus({ status }: { status: string }) {
  const t = await getTranslations("platform");
  return (
    <StatusBadge tone={status === "active" ? "served" : "warning"}>
      {t("status", { status })}
    </StatusBadge>
  );
}
