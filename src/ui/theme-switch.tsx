"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";

import { cn } from "./cn";
import { Icon } from "./icon";
import { THEME_COOKIE, THEME_ICONS, type Theme } from "./theme";

const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;
const CHOICES = ["system", "light", "dark"] as const;
type Choice = (typeof CHOICES)[number];

function saveChoice(choice: Choice) {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  const maxAge = choice === "system" ? 0 : ONE_YEAR_IN_SECONDS;
  const value = choice === "system" ? "" : choice;
  document.cookie = `${THEME_COOKIE}=${value}; path=/; max-age=${maxAge}; samesite=lax${secure}`;
}

/**
 * System, light or dark on this device (DESIGN.md §5), as a segmented
 * control, saved in the theme cookie and rendered again on the server, like
 * the locale switch (ADR-0018). Needs the `theme` messages.
 */
export function ThemeSwitch({ current }: { current: Theme | undefined }) {
  const t = useTranslations("theme");
  const router = useRouter();
  const [, startTransition] = useTransition();
  // Shown at once and kept until the refreshed page confirms it. The radios
  // stay enabled: disabling the focused one would drop keyboard focus.
  const [selected, setSelected] = useOptimistic<Choice>(current ?? "system");

  function choose(choice: Choice) {
    saveChoice(choice);
    startTransition(() => {
      setSelected(choice);
      router.refresh();
    });
  }

  return (
    <fieldset>
      <legend className="sr-only">{t("label")}</legend>
      <div className="grid grid-cols-3 gap-1 rounded-md bg-surface-hover p-1">
        {CHOICES.map((choice) => (
          <label
            key={choice}
            className={cn(
              "flex min-h-touch cursor-pointer items-center justify-center gap-2 rounded-sm px-2 text-label transition-colors duration-150 ease-out md:min-h-control",
              selected === choice
                ? "bg-surface text-fg shadow-xs"
                : "text-fg-secondary hover:text-fg",
              "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus",
            )}
          >
            <input
              type="radio"
              name="theme"
              value={choice}
              className="sr-only"
              checked={selected === choice}
              onChange={() => choose(choice)}
            />
            <Icon icon={THEME_ICONS[choice]} size="small" />
            {t(choice)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
