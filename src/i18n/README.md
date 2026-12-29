# i18n

Presentation-side localization: next-intl setup, message catalogs, request locale detection, the translator and formatters (always in the venue's timezone). The locales and `LocalizedText` with its resolver live in `src/core/i18n/` ([ADR-0019](../../docs/adr/0019-locales-and-localized-text-in-core.md)). The locale is resolved per request and never appears in the URL ([ADR-0018](../../docs/adr/0018-locale-resolved-per-request-without-locale-in-url.md)).

- **May import:** `core`.
- **Imported only by:** `api`, `app`. `core`, `application` and `infra` never import `i18n`.

## Files
- `request.ts`: loaded by the next-intl plugin for every request; resolves the locale and loads its catalog.
- `locale.ts`: resolves the request locale from the `NEXT_LOCALE` cookie (the explicit choice), then `Accept-Language`, then the platform default.
- `format.ts`: the only way to display dates and times. Instants take the venue's IANA timezone; wall-clock times and calendar dates are never converted; relative times take `now` from `serverTime` or the `Clock`. A lint rule rejects next-intl's formatters and `Intl` date formatting elsewhere, and the global next-intl `timeZone` is `UTC`.
- `pseudo.ts`: the pseudo-locale for layout checks (DESIGN.md §7): the EN catalog with accented letters, about 40% longer and in brackets, ICU arguments and plurals kept. `request.ts` serves it for the `NOTQUEUE_PSEUDO_LOCALE=1` cookie when the server runs with `NOTQUEUE_PSEUDO_LOCALE=1` (Playwright sets it) and never on production. It is not a `Locale`: no switcher, no catalog file.
- `translator.ts`: `getTranslator(locale, namespace)` for code outside React, such as notification templates; `src/server/` wires it into the port that needs it.
- `emails/`: the app's own emails, rendered per locale with `getTranslator` (`invitation-email.ts`, [ADR-0037](../../docs/adr/0037-app-sent-staff-emails-over-smtp.md)); `src/server/` hands them to the `EmailSender`.
- `messages/`: one catalog per locale (`en.json`, `pl.json`), nested by surface. `en.json` is the type source (`next-intl.d.ts`), so an unknown key is a type error.

## Adding a message
1. Add the key to `messages/en.json` and `messages/pl.json` under the surface's namespace. Use ICU syntax: `{name}` for arguments, `{count, plural, ...}` with `one`, `few`, `many` and `other` in Polish.
2. Translate in Server Components with `getTranslations(namespace)`. A client component gets only its namespaces: pick them from `getMessages()` into a `NextIntlClientProvider` around it (see `src/app/page.tsx`).
3. `pnpm i18n:check` (part of `pnpm check` and CI) fails on missing keys, invalid ICU, arguments that differ from EN and incomplete plurals.

## Adding a locale
Add it to `LOCALES` in `src/core/i18n/locale.ts` ([ADR-0019](../../docs/adr/0019-locales-and-localized-text-in-core.md)) and add `messages/<locale>.json`. `pnpm i18n:check` then lists every message still missing.
