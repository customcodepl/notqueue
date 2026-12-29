"use client";

import * as Sentry from "@sentry/nextjs";
import { createTranslator, type Messages } from "next-intl";
import { useEffect, useState } from "react";

import type { Locale } from "@/core/i18n/locale";
import { LOCALE_COOKIE, resolveRequestLocale } from "@/i18n/locale";
import { Button } from "@/ui/button";
import { inter } from "@/ui/font";
import { parseTheme, THEME_COOKIE, type Theme } from "@/ui/theme";

import "./globals.css";

interface Texts {
  locale: Locale;
  theme: Theme | undefined;
  heading: string;
  retry: string;
}

// Last-resort fallback when the root layout fails, so there is no next-intl
// provider: the locale is resolved again from the cookie and the browser.
// The catalog is loaded only now, because this component ships with every
// page and a static import would add every catalog to the bundle.
function readCookie(name: string): string | undefined {
  return document.cookie
    .split("; ")
    .find((entry) => entry.startsWith(`${name}=`))
    ?.split("=")[1];
}

async function loadTexts(): Promise<Texts> {
  const cookie = readCookie(LOCALE_COOKIE);
  const locale = resolveRequestLocale({
    cookie,
    acceptLanguage: navigator.languages.join(","),
  });
  const { default: messages } = (await import(
    `@/i18n/messages/${locale}.json`
  )) as { default: Messages };
  const t = createTranslator({ locale, messages, namespace: "globalError" });
  return {
    locale,
    theme: parseTheme(readCookie(THEME_COOKIE)),
    heading: t("heading"),
    retry: t("retry"),
  };
}

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [texts, setTexts] = useState<Texts | null>(null);

  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  useEffect(() => {
    loadTexts().then(setTexts, (loadError: unknown) =>
      Sentry.captureException(loadError),
    );
  }, []);

  return (
    <html
      lang={texts?.locale}
      data-theme={texts?.theme}
      className={inter.variable}
    >
      <body>
        {texts && (
          <main className="mx-auto flex max-w-md flex-col gap-6 px-4 py-12">
            <h1 className="text-h1">{texts.heading}</h1>
            <Button className="self-start" onClick={reset}>
              {texts.retry}
            </Button>
          </main>
        )}
      </body>
    </html>
  );
}
