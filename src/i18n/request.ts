import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";

import { LOCALE_COOKIE, resolveRequestLocale } from "./locale";
import type enMessages from "./messages/en.json";
import {
  PSEUDO_LOCALE_COOKIE,
  pseudoCatalog,
  pseudoLocaleEnabled,
} from "./pseudo";

let pseudoMessages: typeof enMessages | undefined;

// Loaded by the next-intl plugin (next.config.ts) for every request
// (ADR-0018): no locale in the URL, so the locale comes from the request.
export default getRequestConfig(async () => {
  const jar = await cookies();
  // Formatting goes through format.ts with the venue's timezone; UTC here
  // makes a path that skips it visibly wrong instead of plausibly local.
  const timeZone = "UTC";

  // The pseudo-locale for layout checks: English formatting with longer,
  // accented messages; never on production (pseudo.ts).
  if (
    pseudoLocaleEnabled({
      NOTQUEUE_PSEUDO_LOCALE: process.env.NOTQUEUE_PSEUDO_LOCALE,
      VERCEL_ENV: process.env.VERCEL_ENV,
    }) &&
    jar.get(PSEUDO_LOCALE_COOKIE)?.value === "1"
  ) {
    pseudoMessages ??= pseudoCatalog(
      (await import("./messages/en.json")).default,
    );
    return { locale: "en", timeZone, messages: pseudoMessages };
  }

  const locale = resolveRequestLocale({
    cookie: jar.get(LOCALE_COOKIE)?.value,
    acceptLanguage: (await headers()).get("accept-language"),
  });

  return {
    locale,
    timeZone,
    messages: (await import(`./messages/${locale}.json`)).default,
  };
});
