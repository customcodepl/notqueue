import { Globe } from "lucide-react";
import { NextIntlClientProvider } from "next-intl";
import Link from "next/link";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { cookies } from "next/headers";

import { getAuthContext } from "@/server/session";
import { cn } from "@/ui/cn";
import { Icon } from "@/ui/icon";
import { PageShell, type NavItem } from "@/ui/page-shell";
import { MenuSection, SettingsMenu } from "@/ui/settings-menu";
import { parseTheme, THEME_COOKIE, THEME_ICONS } from "@/ui/theme";
import { ThemeSwitch } from "@/ui/theme-switch";

import { LocaleSwitcher } from "../locale-switcher";
import { isOperator } from "./operator";
import { SignOutButton } from "./sign-out-button";

type Section = "organizations" | "console" | "account";

/**
 * The shell of every staff, admin and operator screen: `PageShell` with the
 * settings menu (language, theme and, when signed in, the navigation for
 * phones and sign out) and, when signed in, the navigation row. Each client
 * part gets only its namespaces.
 */
export async function AppShell({
  section,
  width,
  tone,
  children,
}: {
  /** The current section; leave it out on pages for the signed out. */
  section?: Section;
  width?: "narrow" | "wide";
  tone?: "default" | "subtle";
  children: React.ReactNode;
}) {
  const t = await getTranslations("shell");
  const tLocale = await getTranslations("localeSwitcher");
  const tTheme = await getTranslations("theme");
  const { localeSwitcher, theme, shell, errors } = await getMessages();
  const locale = await getLocale();
  const current = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  const auth = section ? await getAuthContext() : undefined;
  const signedIn = auth?.status === "signed_in";
  const operator = signedIn && (await isOperator(auth.identity.userId));

  const nav: NavItem[] = signedIn
    ? [
        { section: "organizations" as const, href: "/app" },
        ...(operator
          ? [{ section: "console" as const, href: "/platform" }]
          : []),
        { section: "account" as const, href: "/account/password" },
      ].map((item) => ({
        href: item.href,
        label: t(`nav.${item.section}`),
        current: item.section === section,
      }))
    : [];

  const menu = (
    <SettingsMenu
      label={t("settings")}
      closeLabel={t("close")}
      summary={
        <>
          <Icon icon={Globe} size="small" />
          <span className="text-label">{locale.toUpperCase()}</span>
          <Icon icon={THEME_ICONS[current ?? "system"]} size="small" />
        </>
      }
    >
      {nav.length > 0 && (
        <MenuSection title={t("navigation")} className="md:hidden">
          <ul className="flex flex-col">
            {nav.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={item.current ? "page" : undefined}
                  className={cn(
                    "flex min-h-touch items-center rounded-md px-3 text-body transition-colors duration-150 ease-out hover:bg-surface-hover active:bg-surface-active",
                    item.current
                      ? "bg-surface-hover font-medium text-fg"
                      : "text-fg-secondary",
                  )}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </MenuSection>
      )}
      <MenuSection title={tLocale("label")}>
        <NextIntlClientProvider messages={{ localeSwitcher }}>
          <LocaleSwitcher />
        </NextIntlClientProvider>
      </MenuSection>
      <MenuSection title={tTheme("label")}>
        <NextIntlClientProvider messages={{ theme }}>
          <ThemeSwitch current={current} />
        </NextIntlClientProvider>
      </MenuSection>
      {signedIn && (
        <NextIntlClientProvider messages={{ shell, errors }}>
          <SignOutButton />
        </NextIntlClientProvider>
      )}
    </SettingsMenu>
  );

  return (
    <PageShell
      menu={menu}
      nav={nav}
      width={width}
      tone={tone}
      homeHref={signedIn ? "/app" : "/"}
    >
      {children}
    </PageShell>
  );
}
