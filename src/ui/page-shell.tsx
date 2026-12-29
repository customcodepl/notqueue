import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { cn } from "./cn";
import { Wordmark } from "./wordmark";

export type NavItem = { href: string; label: string; current?: boolean };

/**
 * The frame of the staff, admin and operator screens: a skip link, a header
 * row with the wordmark linking home and the caller's menu, a navigation
 * row of its own from `md` up (phones get the links in the menu), and the
 * main content, narrow for forms or wide for tables. `tone="subtle"` puts
 * the page on the subtle background, for a lone card such as sign-in.
 */
export async function PageShell({
  menu,
  nav = [],
  width = "wide",
  tone = "default",
  homeHref = "/",
  children,
}: {
  menu?: React.ReactNode;
  nav?: NavItem[];
  width?: "narrow" | "wide";
  tone?: "default" | "subtle";
  homeHref?: string;
  children: React.ReactNode;
}) {
  const t = await getTranslations("shell");
  return (
    <div
      className={cn(
        "flex min-h-dvh flex-col wrap-break-word",
        tone === "subtle" ? "bg-subtle" : "bg-bg",
      )}
    >
      <a
        href="#main"
        className="sr-only rounded-md bg-surface p-4 text-label text-fg focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10"
      >
        {t("skipToContent")}
      </a>
      <header
        className={cn(
          "border-border",
          tone === "subtle" ? "" : "border-b bg-surface",
        )}
      >
        <div className="mx-auto flex min-h-bar w-full max-w-5xl items-center justify-between gap-4 px-4 md:px-6">
          <Link
            href={homeHref}
            aria-label={t("home")}
            className="flex min-h-touch items-center rounded-md"
          >
            <Wordmark className="h-6" />
          </Link>
          {menu}
        </div>
        {nav.length > 0 && (
          <nav
            aria-label={t("navigation")}
            className="mx-auto hidden w-full max-w-5xl px-4 md:block md:px-6"
          >
            <ul className="flex flex-wrap gap-6">
              {nav.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={item.current ? "page" : undefined}
                    className={cn(
                      "flex min-h-touch items-center border-b-2 text-label transition-colors duration-150 ease-out",
                      item.current
                        ? "border-fg text-fg"
                        : "border-transparent text-fg-secondary hover:text-fg",
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>
      <main
        id="main"
        className={cn(
          "mx-auto flex w-full flex-1 flex-col gap-6 px-4 py-6 md:px-6 md:py-8",
          width === "narrow" ? "max-w-md" : "max-w-5xl",
        )}
      >
        {children}
      </main>
    </div>
  );
}

/**
 * The top of a page: an optional link back, a short orange eyebrow, the
 * heading, a description and the page's actions, beside the text from `md`
 * up and below it on phones.
 */
export function PageHeader({
  back,
  eyebrow,
  title,
  description,
  actions,
}: {
  back?: React.ReactNode;
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4">
      {back}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          {eyebrow && <p className="text-label text-accent">{eyebrow}</p>}
          <h1 className="text-h1 text-fg md:text-h1-lg">{title}</h1>
          {description && (
            <div className="text-small text-muted">{description}</div>
          )}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        )}
      </div>
    </div>
  );
}
