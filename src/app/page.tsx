import { getTranslations } from "next-intl/server";

import { PageShell } from "@/ui/page-shell";

import { ShellActions } from "./_shell/shell-actions";

// Placeholder page, replaced by the first real screen.
export default async function Home() {
  const t = await getTranslations("home");

  return (
    <PageShell width="narrow" actions={<ShellActions />}>
      <h1 className="text-h1">{t("heading")}</h1>
      <p className="text-body text-muted">{t("tagline")}</p>
    </PageShell>
  );
}
