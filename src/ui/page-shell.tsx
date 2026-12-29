import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { cn } from "./cn";
import { Wordmark } from "./wordmark";

/**
 * The frame of the staff, admin and operator screens: a skip link, the
 * wordmark linking home, the caller's actions (language, theme, sign out),
 * and the main content, narrow for forms or wide for tables.
 */
export async function PageShell({
  actions,
  width = "wide",
  homeHref = "/",
  children,
}: {
  actions?: React.ReactNode;
  width?: "narrow" | "wide";
  homeHref?: string;
  children: React.ReactNode;
}) {
  const t = await getTranslations("shell");
  return (
    <div className="flex min-h-dvh flex-col wrap-break-word">
      <a
        href="#main"
        className="sr-only rounded-sm bg-surface p-4 text-body-strong text-fg focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        {t("skipToContent")}
      </a>
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <Link
            href={homeHref}
            aria-label={t("home")}
            className="flex min-h-touch-staff items-center"
          >
            <Wordmark className="h-6" />
          </Link>
          {actions && (
            <div className="flex flex-wrap items-center gap-2">{actions}</div>
          )}
        </div>
      </header>
      <main
        id="main"
        className={cn(
          "mx-auto flex w-full flex-1 flex-col gap-6 px-4 py-8",
          width === "narrow" ? "max-w-md" : "max-w-5xl",
        )}
      >
        {children}
      </main>
    </div>
  );
}
