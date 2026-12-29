"use client";

import { Check } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { LOCALES, type Locale } from "@/core/i18n/locale";
import { LOCALE_COOKIE } from "@/i18n/locale";
import { cn } from "@/ui/cn";
import { Icon } from "@/ui/icon";

const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;

function saveChoice(locale: Locale) {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${ONE_YEAR_IN_SECONDS}; samesite=lax${secure}`;
}

// Saves the explicit choice in the cookie and re-renders on the server
// (ADR-0018). The old page stays visible until the new one arrives.
export function LocaleSwitcher() {
  const current = useLocale();
  const t = useTranslations("localeSwitcher");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function choose(locale: Locale) {
    // The radios stay enabled while the page reloads: disabling the focused
    // one would drop keyboard focus.
    if (isPending) return;
    saveChoice(locale);
    startTransition(() => router.refresh());
  }

  return (
    <fieldset aria-busy={isPending || undefined}>
      <legend className="sr-only">{t("label")}</legend>
      <div className="flex flex-col">
        {LOCALES.map((locale) => (
          <label
            key={locale}
            lang={locale}
            className={cn(
              "flex min-h-touch cursor-pointer items-center justify-between gap-4 rounded-md px-3 text-body transition-colors duration-150 ease-out hover:bg-surface-hover active:bg-surface-active md:min-h-control md:text-small",
              "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus",
              locale === current ? "font-medium text-fg" : "text-fg-secondary",
            )}
          >
            <input
              type="radio"
              name="locale"
              value={locale}
              className="sr-only"
              checked={locale === current}
              onChange={() => choose(locale)}
            />
            {t(`names.${locale}`)}
            {locale === current && <Icon icon={Check} size="small" />}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
