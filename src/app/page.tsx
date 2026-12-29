import { getTranslations } from "next-intl/server";

import { AppShell } from "./_shell/app-shell";

// Placeholder page, replaced by the first real screen.
export default async function Home() {
  const t = await getTranslations("home");

  return (
    <AppShell width="narrow">
      <div className="flex flex-col gap-2">
        <h1 className="text-h1 md:text-h1-lg">{t("heading")}</h1>
        <p className="text-body text-muted">{t("tagline")}</p>
      </div>
    </AppShell>
  );
}
