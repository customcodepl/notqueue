# F-DESIGN-SYSTEM: Design system in code

- **Stage:** 2 (Design foundations)
- **Status:** done (2026-12-29); plan approved 2026-12-29
- **Depends on:** F-DESIGN-MOCKUPS, F-FOUND-I18N, F-FOUND-PIPELINE, F-PLATFORM-CONSOLE (all `done`)
- **Unblocks:** F-VENUE-LOCALES, F-QUEUE-JOIN, F-STAFF-DASHBOARD, F-STAFF-MGMT, F-VENUE-STATS, and through them every later UI feature; closes Stage 2
- **ADRs:** [ADR-0023](../../adr/0023-venue-branding-logo-and-accent-color.md) (brand token, contrast adjustment), [ADR-0024](../../adr/0024-ui-foundation-shadcn-and-two-layer-tokens.md) (shadcn/ui, two-layer tokens, lint), [ADR-0025](../../adr/0025-self-hosted-fonts-and-ui-assets.md) (self-hosted Inter and Lucide), [ADR-0026](../../adr/0026-accessibility-target-wcag-aa-plus-aaa-status-contrast.md) (axe, token pairs), [ADR-0018](../../adr/0018-locale-resolved-per-request-without-locale-in-url.md) (locale cookie, for the pseudo-locale), [ADR-0020](../../adr/0020-stage-demos-partly-automated-on-previews.md) (Stage 2 demo); new: [ADR-0043](../../adr/0043-web-performance-budgets-checked-in-ci.md) (decision 12)

## Goal
The tokens, fonts, icons and base components from [DESIGN.md](../../DESIGN.md) §3 are in the codebase, every Stage 1 screen is restyled with them in light and dark, and CI fails on an accessibility violation, a clipped or overflowing layout in the pseudo-locale, a token pair below its contrast target, an ad-hoc color or size, or a page over the performance budgets. This meets ROADMAP Stage 2 "Done when": the token and component foundation is in the codebase, with the baseline design checks wired into CI.

## Scope
- **Tokens** in `src/app/globals.css` (Tailwind v4 `@theme`, two layers, ADR-0024):
  - primitive tokens: the palette behind DESIGN.md §3.2, the type scale, spacing, radius and motion;
  - semantic tokens: every color token in the §3.2 table, light and dark; `brand` defaults to the product color (`primary` in light, `primary-text` in dark);
  - Tailwind's default palette and the scales outside DESIGN.md are removed from the theme, so only our tokens exist as classes (decision 7);
  - a `tabular-nums` default for numbers and `prefers-reduced-motion` handling.
- **Theme** (decision 6, DESIGN.md §5): light, dark and "system", rendered on the server from a cookie, with no flash and no inline script. A theme switch on the staff, admin and operator screens; the customer pages follow the system only.
- **Contrast** in `core/design/` (ADR-0023 follow-up, decision 8):
  - the WCAG 2 contrast ratio;
  - `adjustAccent(accent, mode)`, which returns a `brand` color and its label color that meet the targets, keeping the hue.
  - A unit test checks every semantic token pair from the §3.2 table against its target in both modes (ADR-0026 follow-up).
- **Brand scope:** `BrandScope`, a component that sets `--color-brand` and `--color-on-brand` for a subtree from an accent through `adjustAccent`. F-QUEUE-JOIN uses it with the product default; F-VENUE-BRANDING passes the venue's accent.
- **Font** (decision 4): Inter variable, subset, committed and loaded with `next/font/local`.
- **Wordmark** (F-DESIGN-MOCKUPS deviation 1, decision 5): `public/brand/notqueue-wordmark.svg`, outlined from the same Inter file, and a `Wordmark` component colored by tokens.
- **Icons:** `lucide-react`, through an `Icon` wrapper with the §3.3 sizes (20 px next to text, 24 px on buttons, 2 px stroke), hidden from screen readers unless labelled.
- **UI layer `src/ui/`** (decision 1), with the base components the Stage 1 screens need, copied from shadcn/ui and adapted to our tokens (decisions 2 and 3):
  - `Button`: primary, secondary, ghost and destructive variants; sizes for customer (44 px), staff (48 px) and primary staff actions (56 px); pill shape.
  - Form controls: `Field` (label, hint, error, `aria-describedby`, replacing `platform/_console/field.tsx`), `Input`, `NativeSelect`, `Checkbox`, `RadioGroup`.
  - Layout and content: `Card`, `Table`, `Alert` (`role="alert"` or `role="status"`), `StatusBadge` (status token plus a word, never color alone), `Link`.
  - Page structure: `PageShell` (wordmark, locale switch, theme switch, sign out) and `ThemeSwitch`.
- **Lint against ad-hoc colors and sizes** (ADR-0024 follow-up, decision 7).
- **Pseudo-locale** (DESIGN.md §7, decision 9): English with accented letters and about 40% longer text. It is enabled only by a server flag, which Playwright sets and production never does.
- **Restyled Stage 1 screens** (decision 13) on the product brand, light and dark, PL and EN:
  - `/`, `/login`, `/login/check-email`, `/account/password`, `/invite`, `/app` and `/app/orgs/[orgId]/invitations`;
  - `/platform`, `/platform/orgs/new` and `/platform/orgs/[orgId]`;
  - the global error page.
  The basic control rules in `globals.css` go away.
- **Checks in CI:**
  - **axe** (decision 10): `@axe-core/playwright` on every screen above, light and dark, in all three Playwright projects.
  - **Layout** (decision 10): no horizontal scroll and no clipped text, in PL and the pseudo-locale, at phone and tablet sizes.
  - **Performance budgets** (decision 12, ADR-0043): JS size, LCP, CLS and an interaction-latency proxy for INP on the public pages.
- **Docs:**
  - DESIGN.md: the status line, the §1 budgets (decision 12) and the decision log.
  - `docs/demos/stage-2.md`: the Stage 2 demo.
  - ROADMAP question 25: field measurement of Core Web Vitals (decision 12).
  - CLAUDE.md and README: the `src/ui` layer (decision 1).
  - `src/app/README.md` and a new `src/ui/README.md`.
  - ADR-0043.

What later features need from this one:
- **F-QUEUE-JOIN, F-QUEUE-STATUS, F-CALLED-EXPERIENCE:**
  - the customer sizes and `BrandScope`;
  - the performance check, to which each adds its pages;
  - axe on their screens, with the AAA contrast rule (`color-contrast-enhanced`) turned on for the status and called screens.
- **F-STAFF-DASHBOARD:** the staff sizes, `ThemeSwitch` and the dark tokens.
- **F-VENUE-SETTINGS:** a venue default the theme can fall back to. The device's cookie stays first.
- **F-VENUE-BRANDING:** `adjustAccent`, for the preview of the adjusted color in both modes.
- **F-VENUE-LOCALES:** `PageShell`, extended into the venue-admin navigation shell.
- **Every UI feature:** the lint rules, the axe and layout helpers, and the components. Each Radix primitive added later is checked against the JS budget (ADR-0024).

## Out of scope
| Item | Feature that delivers it |
|---|---|
| Components no Stage 1 screen uses (Dialog, Toast, Tabs, Sheet, Popover) | The feature that first needs each one, checked against the JS budget |
| The venue-admin navigation shell | F-VENUE-LOCALES |
| The venue's default staff theme | F-VENUE-SETTINGS |
| Venue logo and accent color input, preview | F-VENUE-BRANDING |
| AAA contrast rule in axe on the status and called screens | F-QUEUE-STATUS, F-CALLED-EXPERIENCE (the screens don't exist yet) |
| Field measurement of Core Web Vitals (real users) | ROADMAP question 25, F-RELEASE-READINESS (decision 12) |
| Cyrillic in the font subset | The feature that adds a Cyrillic locale (decision 4) |
| A QA agent for demo scripts and visual checks (F-FOUND-PREVIEW-E2E: "revisit with F-DESIGN-SYSTEM") | Revisited in Stage 3, once there are customer screens (decision 11) |
| Screenshot baselines (visual regression) | Not in v1 (decision 10) |
| CSP for styles and fonts | F-SEC-HARDENING (ADR-0025 follow-up) |

## Affected modules
- **core:** `design/` (new): `contrast.ts` (relative luminance, contrast ratio, OKLCH conversion), `accent.ts` (`adjustAccent`). Pure, no dependencies.
- **ui (new layer, decision 1):** `src/ui/`: components, `cn`, `Icon`, `Wordmark`, `BrandScope`, `ThemeSwitch`, `PageShell`, the Inter file, `README.md`. It may import `core` and `i18n`; only `app` imports it.
- **app:** `layout.tsx` (font, `data-theme`), `globals.css` (tokens), every Stage 1 screen restyled, `platform/_console/field.tsx` replaced by `ui/field`.
- **i18n:**
  - `theme.ts`: the theme cookie, read like the locale cookie;
  - `pseudo.ts`: turns the EN catalog into the pseudo-locale;
  - `request.ts`: serves the pseudo catalog when the flag is on;
  - new messages for the theme switch, the shell and the renamed venue label (decision 13).
- **Repo config:**
  - `package.json`: `lucide-react`, `class-variance-authority`, `tailwind-merge`, `clsx`; dev: `@axe-core/playwright`, `eslint-plugin-better-tailwindcss`;
  - `eslint.config.mjs`, `.dependency-cruiser.cjs` (the `ui` layer), `playwright.config.ts` (the pseudo-locale flag);
  - new specs `e2e/a11y.spec.ts`, `e2e/layout.spec.ts`, `e2e/performance.spec.ts`;
  - the font licence (OFL) next to the font file.
- **Docs:** listed under "Scope".

## Data model and API changes
None. No tables, endpoints or problem codes change.

## Conventions
- **UI:** components use semantic tokens only, and lint rejects classes outside the theme and arbitrary values (decision 7). Touch targets come from the `Button` and control sizes (DESIGN.md §3.2). Checked at phone and tablet sizes and in the pseudo-locale.
- **Accessibility:** WCAG 2.2 AA through axe on every screen in light and dark. The token pairs are checked against AA, and the key customer pairs (`fg`, `called` with `on-called`, the status tokens) against AAA 7:1. Focus ring: `focus` token, 2 px with a 2 px offset. Nothing is told by color alone (`StatusBadge` always has a word).
- **i18n:**
  - no hardcoded strings: the theme switch, the shell, the wordmark's accessible name and error texts go through next-intl in PL and EN;
  - client components get only their namespaces;
  - the pseudo-locale never reaches production (decision 9).
- **GDPR:** the theme cookie holds `light` or `dark` only, a preference the user set; no PII anywhere in this feature. Fonts and icons come from our own origin (ADR-0025).
- **Time:** none, no dates or times are added.
- **Tenant isolation, audit, outbox:** not touched; no endpoints.
- **Layers:**
  - `core/design` is pure;
  - `ui` gets no `application`, `infra` or `server` import (dependency-cruiser);
  - only Next.js entry points import `src/server`, unchanged.

## UI screens
- **No mockup covers the Stage 1 screens** (DESIGN.md §8 lists the customer, staff, venue-admin and poster screens). They follow the forms, cards and tables of the approved venue-admin mockups (queue configuration, venue settings: [hi-fi mockups](https://claude.ai/artifact/VVwQpFVRfcrK9xxbyjLEiU) version 13, [mockups-v1.pdf](../../design/mockups-v1.pdf)) and DESIGN.md §1: the operator console is functional over polished, and the sign-in and invitation screens follow the venue-admin surface.
- **Theme:** the staff, admin and operator surfaces follow the system with a switch (DESIGN.md §5).
- **Brand:** the product brand only (ADR-0023); the wordmark sits in the shell.
- **Each screen is checked:**
  - at 390 × 844 (phone), 820 × 1180 and 1180 × 820 (tablet) and desktop;
  - in PL, EN and the pseudo-locale;
  - in light and dark.
- **The product owner approves** the restyled screens on the preview in the Stage 2 demo.
- **The Stage 1 demo findings** are fixed (decision 13):
  - the venues on the organization's page become a table with column headers (name, address in the link, timezone, status);
  - the "Adres lokalu" label is renamed, since the field is the venue's part of the link, not a street address.

## Test plan
- **Unit:**
  - contrast ratio against known WCAG values;
  - `adjustAccent`:
    - the mockup sample `#F59E0B` comes out at ≥ 4.5:1 with its label in light, and is kept in dark (8.1:1 with dark text);
    - black, white and a too-light yellow are adjusted;
    - hue is kept within a few degrees;
    - every output stays in the sRGB gamut;
  - token pairs: the test reads `globals.css` and checks every pair from the §3.2 table against its target in both modes;
  - the pseudo-locale transform keeps ICU arguments, plurals and tags intact, and `i18n:check` validates its output;
  - the theme cookie parser accepts `light` and `dark` only.
- **E2E (Playwright, local stack in CI):**
  - `a11y.spec.ts`: axe (WCAG 2.0, 2.1 and 2.2 A and AA) on every Stage 1 screen, light and dark, in all three projects. Signed-in screens use the seeded users, as the current specs do; the operator screens run `@local` only.
  - `layout.spec.ts`: each screen in PL and the pseudo-locale at 320 px and 390 px wide and on the tablet; it fails if the document scrolls sideways or a text element's content is clipped.
  - `performance.spec.ts` (decision 12): the public pages under Chromium mobile emulation; it fails over the budgets.
  - The existing specs keep passing: the restyle keeps the roles, names and labels their locators use.
- **Preview:** the same suites run on every PR preview (`pnpm e2e:preview`), except the `@local` ones.
- **Manual (Stage 2 demo):**
  - the restyled screens on a real iPhone (Safari) and Android phone (Chrome) and a tablet in portrait and landscape;
  - VoiceOver and TalkBack on sign in and create tenant;
  - a side-by-side look at the venue-admin mockups.

## Implementation steps
1. `docs(design): add f-design-system plan`: this plan with the approved decisions, ADR-0043, DESIGN.md §1 budgets, ROADMAP question 25, "Next up" `approved`.
2. `feat(core): add contrast ratio and accent adjustment`: `core/design/` with its unit tests.
3. `feat(ui): add design tokens, inter and the theme`:
   - the `@theme` layers in `globals.css`;
   - the subset Inter through `next/font/local`, with its licence;
   - the theme cookie and `data-theme` in the root layout;
   - the token-pair test.
   The screens look plain but work: the old control rules stay until step 7.
4. `build(lint): reject ad-hoc colors and sizes`: the lint plugin and rules; the existing classes fixed.
5. `feat(ui): add the ui layer and base components`:
   - `src/ui/` with its README and the dependency-cruiser rule;
   - the components listed under "Scope", `Icon`, the `Wordmark` and its SVG, `BrandScope`, `ThemeSwitch`, `PageShell`;
   - the theme and shell messages.
6. `feat(i18n): add the pseudo-locale`: the transform, the flag, the Playwright setting.
7. `feat(auth): restyle the sign-in, invitation and account screens`: `/`, the login, check-email, password, invite, `/app` and invitations screens, the global error page; the old control rules removed from `globals.css`.
8. `feat(platform): restyle the operator console`: the three console screens, the venue table, the renamed label.
9. `test(e2e): check accessibility and layout on every screen`: `a11y.spec.ts`, `layout.spec.ts`; fixes for what they find.
10. `test(e2e): check the performance budgets`: `performance.spec.ts`, the measured values recorded here.
11. `docs(design): close f-design-system`:
    - `docs/demos/stage-2.md`;
    - DESIGN.md status line, CLAUDE.md, README, `src/app/README.md`;
    - FEATURES (status `done`, Progress, Next up);
    - the deviations.

## Done when
- **Stage 2 "Done when":** the tokens and base components are in the codebase, the Stage 1 screens are restyled with them, and axe, layout, token-contrast, lint and performance checks run in CI and pass.
- **Demo:** `docs/demos/stage-2.md` has been run on the preview of this PR. The automated steps count through a green "Preview E2E"; the screen-reader pass, the real-device check and the product owner's approval of the restyled screens are done by hand.
- **Baseline:**
  - lint, typecheck, unit, integration and E2E pass in CI;
  - `pnpm docs:check` and `pnpm i18n:check` pass;
  - `docs-reviewer` and `code-reviewer` findings are fixed or answered in the PR;
  - the UI matches DESIGN.md;
  - axe passes;
  - PL and the pseudo-locale show no clipped or overlapping text.
- **Isolation suite:** unchanged, since no endpoints are added.

## Risks and open questions
- **The JS budget in DESIGN.md can't be met.** It says 100 KB gzip, but the home page already loads 221 KB (F-FOUND-I18N deviation 6; Next.js 16 and React 19 alone are 170 KB). Decision 12 replaces it with a measured budget, so the CI check guards something reachable.
- **Lab timing is noisy on shared CI runners.** Mitigation:
  - JS size and CLS are deterministic and block;
  - LCP and the interaction latency run under fixed CPU and network emulation, Chromium only, with Playwright's retries and thresholds at the "good" limits.
  - If they still flake, they become report-only. That would be a deviation, and it needs your approval.
- **No mockup for the Stage 1 screens.** Mitigation: they reuse the venue-admin patterns, and you approve them on the preview before the stage closes.
- **Tailwind lint on a CSS-first config.** `eslint-plugin-better-tailwindcss` reads the theme from `globals.css`, and it may slow lint down or miss classes built at runtime. Mitigation: class names stay literal (no concatenation, also a rule of the plugin), and lint time is measured in step 4.
- **The pseudo-locale must never reach production.** Mitigation:
  - the flag is read on the server only, and is ignored when `VERCEL_ENV` is `production`;
  - a unit test covers that.
- **Inline `style` for the brand variables.** `BrandScope` sets CSS variables in a `style` attribute, which a strict CSP `style-src` blocks unless allowed. F-SEC-HARDENING has to allow inline style attributes, as Next.js itself needs, or set the variables in a server-rendered `<style>` with a nonce. This is noted for that plan.
- **Blocking ROADMAP questions:** none name F-DESIGN-SYSTEM. Questions 13, 15, 16, 17 and 19 (design) are resolved.

## Decisions (approved 2026-12-29)
All recommendations were accepted, including the CLAUDE.md and README edit for the `src/ui` layer (decision 1). Decision 12 is recorded in [ADR-0043](../../adr/0043-web-performance-budgets-checked-in-ci.md), DESIGN.md §1 and ROADMAP question 25.

1. **Where UI components live:** recommended a new layer `src/ui/`. It may import `core` and `i18n`, and only `app` imports it, enforced by dependency-cruiser. This keeps components out of the routing tree and testable on their own. It changes the layer list in CLAUDE.md and README; approving the plan approves that edit. Alternative: `src/app/_ui/` (a private folder: no new layer and no CLAUDE.md change, but the components sit inside the routes).
2. **How shadcn/ui code comes in:** recommended copying each component's source by hand from the shadcn/ui repository at a pinned version and adapting it to our tokens. The `cn` helper uses `clsx` and `tailwind-merge`, and variants use `class-variance-authority`. Radix primitives come through the `radix-ui` package only when a component needs one. The Stage 1 screens need only `Slot`, for `Button` as a link. `tailwind-merge` costs about 7–8 KB gzip on pages with client components, and it's measured in step 10. Alternatives:
   - the `shadcn` CLI with a `components.json` (faster to add components, but it downloads and runs a package, and it writes defaults we'd rewrite anyway);
   - dropping `tailwind-merge` (smaller, but every override of a class has to be avoided by convention).
3. **Form controls:** recommended native `<select>`, checkbox and radio, styled with tokens, instead of Radix Select, Checkbox and RadioGroup. They use no JS, open the phone's own picker, and the Stage 1 forms use seven selects. Alternative: the Radix versions (the same look on every OS, more JS on every form).
4. **Font file:** recommended Inter variable from the official release (OFL, licence committed), subset with `pyftsubset` to Basic Latin, Latin-1 and Latin Extended-A (Polish), punctuation and arrows. It keeps the `wght` axis (400–800) and the `tnum` feature, and loads through `next/font/local` with `display: swap` and its adjusted fallback (no layout shift). Cyrillic is added with a Cyrillic locale. Alternatives:
   - the full Inter with Cyrillic now (larger download on every first visit);
   - `next/font/google` (downloads from Google at build time; ADR-0025 names local files, and the build would depend on Google).
5. **Wordmark SVG:** recommended outlining "notqueue." once from the subset Inter at weight 800 with `fonttools` (Python, run locally; the command goes into `public/brand/README.md`). The SVG is committed, with the dot in the product color, and a `Wordmark` component inlines the same paths with `fg` and `primary` fills, so it follows the theme. Alternative: an `opentype.js` script in `tools/` (repeatable from the repo, but a new dev dependency for a one-off).
6. **Theme mechanism:** recommended a cookie `NOTQUEUE_THEME` (`light` or `dark`; absent means "system").
   - The root layout reads it and sets `data-theme` on `<html>`.
   - The CSS puts the dark tokens under `[data-theme="dark"]`, and under `@media (prefers-color-scheme: dark)` when no theme is set.
   - The server renders the right mode: no flash, no inline script, no CSP hash later.
   - The switch writes the cookie and refreshes, like the locale switch (ADR-0018).
   Alternative: `next-themes` (`localStorage` plus an inline script before paint, which F-SEC-HARDENING then has to allow by hash or nonce; it works without a server round trip).
7. **Lint against ad-hoc colors and sizes:** recommended `eslint-plugin-better-tailwindcss`:
   - `no-unknown-classes`: with Tailwind's default palette and off-scale sizes removed from the theme, `bg-red-500` or `p-5` is an unknown class;
   - `no-restricted-classes`: arbitrary values such as `bg-[#f00]` or `w-[37px]`;
   - `no-concatenated-classes`.
   An exception needs an `eslint-disable` with a reason. Alternative: our own ESLint rule with a regex (no new dependency, but it doesn't know the theme, so it misses unknown classes).
8. **Accent adjustment:** recommended WCAG 2 contrast with adjustment in OKLCH (ADR-0023 sets the behaviour; this is the method). The label color is white or the dark `fg`, whichever contrasts more. If the pair is below 4.5:1, or the accent is below 3:1 against the page background, the function steps the lightness (darker in light mode, lighter in dark mode), keeping the hue and reducing chroma only to stay in sRGB. The brand never carries key status information, so AA is its target (ADR-0026). Alternative: APCA (closer to perception, but a WCAG 3 draft; axe and the EAA use WCAG 2).
9. **Pseudo-locale:** recommended a server flag `NOTQUEUE_PSEUDO_LOCALE=1` (set by the Playwright config, ignored on production) plus a cookie that selects it. The request then uses English formatting with the EN catalog transformed: accented letters, about 40% longer, brackets to show truncation. ICU arguments and plurals are kept, using the ICU parser the repo already has. It is not a `Locale`: it never appears in the switcher, in `LOCALES` or in venue settings. Alternative: a real `pseudo` entry in `LOCALES` (simpler to select, but it leaks into core, the switcher and `i18n:check`).
10. **What CI checks visually:**
    - **axe:** WCAG 2.0, 2.1 and 2.2 A and AA rules on every screen, light and dark, in all three projects; any violation fails.
    - **Layout:** overflow and clipped-text assertions in PL and the pseudo-locale.
    - **Not checked:** no screenshot baselines. The look is checked by hand against the mockups, in the demo.
    Alternatives: axe in Chromium only (faster, misses WebKit differences); screenshot baselines with `toHaveScreenshot` (catches unintended changes, but every intended one needs new baselines, and font rendering differs between machines).
11. **QA agent** (left by F-FOUND-PREVIEW-E2E to "revisit with F-DESIGN-SYSTEM"): recommended not now. axe and the layout checks cover what's deterministic, and the Stage 1 screens are simple. Revisit in Stage 3, with the customer flow. Alternative: an agent that walks the preview and reports visual and longest-locale issues on each PR.
12. **Performance budgets and how CI checks them (ADR):** recommended:
    - **Core Web Vitals targets** for every surface, in DESIGN.md §1: the "good" thresholds at the 75th percentile, LCP ≤ 2.5 s, INP ≤ 200 ms and CLS ≤ 0.1.
    - **JS budget on public pages:** 100 KB gzip is replaced by ≤ 250 KB gzip of JS per page, the 221 KB framework baseline plus room for the customer screens. It is revisited after F-QUEUE-JOIN, with the real join page.
    - **Lab check in CI:** `performance.spec.ts` runs on the production build of the E2E job, in Chromium with mobile emulation (4G network, 4× CPU slowdown). Every check blocks:
      - the gzip size of every script the page loads;
      - CLS;
      - LCP;
      - the longest event duration of the page's main interaction (Event Timing API), as a proxy for INP.
      It covers the public pages (`/`, `/login`, `/invite`); each customer feature adds its pages.
    - **Field measurement:** none in this feature, since there are no real users before the first client. A new ROADMAP question 25 (blocks F-RELEASE-READINESS) chooses between Vercel Speed Insights, a `web-vitals` report to our own endpoint, or none.
    ADR-0043 records the targets, the lab method and the decision to measure the field later. Alternatives:
    - Lighthouse CI (standard scores and reports, but its own Chrome and config in the Playwright image, slower, and a score rather than our thresholds);
    - report-only checks (no flaky failures, but a regression passes);
    - Vercel Speed Insights now (real data from the first day, but a data flow to decide on and nothing to measure yet).
13. **Restyle details:** recommended:
    - every Stage 1 screen in the shared shell, with the wordmark, the locale and theme switches, and sign out on signed-in screens;
    - forms in a single column on cards;
    - the organizations and venues as tables;
    - the slug label renamed from "Adres lokalu" / "Venue address" to "Nazwa w linku" / "Name in the link", with a hint ("małe litery, cyfry i myślniki, np. pizzeria-centrum").
    Alternative: keep the console as plain as it is and restyle only the sign-in and invitation screens (less work; ROADMAP HP-1 lists the restyled console).

## Deviations
1. **The brand label color is fixed per mode, not the better of two (decision 8).** With "white or dark `fg`, whichever contrasts more", the mockup's amber `#F59E0B` in light mode was darkened only to 3:1 against the page and got dark text, unlike the approved mockup (white on a darker amber). `adjustAccent` now uses `on-primary` from DESIGN.md §3.2: white in light mode, the dark `fg` in dark mode, and moves the accent until that label reaches 4.5:1. `#F59E0B` becomes `#a66900` with white (4.5:1), the same hue; the mockup's `#B45309` was Tailwind's amber-700, slightly redder. Dark mode keeps `#F59E0B` with dark text, as in the mockup.
2. **The theme cookie lives in `src/ui/theme.ts`, not `src/i18n/`.** The theme isn't localization; the root layout reads it and `ui` owns the theme switch. The `ui` layer, its README and its dependency-cruiser rules (`ui-imports-outer-layer`, `ui-imported-outside-app`, with fixtures) arrive in step 3 instead of step 5, because the font and the theme are its first files.
3. **The font pins Inter's `opsz` axis at 14** (the text design), besides limiting `wght` to 400–800: 36 KB instead of 54 KB. The display sizes (72 and 96 px) use the text outlines, which are slightly looser than Inter Display. The subset and the command to rebuild it are in `src/ui/fonts/README.md`.
4. **Primitive colors are plain custom properties** (`--palette-*`), not `@theme` variables, so no utility class exists for them and components can only reach the semantic tokens; the semantic tokens use `@theme inline`, so `BrandScope` can override `brand` on a subtree.
5. **The wordmark is outlined from the full `InterVariable.ttf` of the same release, shaped with HarfBuzz** (decision 5 named the subset file and `fonttools` alone). The subset keeps the same outlines, but shaping with kerning needs HarfBuzz, and the -0.04em letter spacing comes from the design system reference's wordmark. `public/brand/README.md` records how.
6. **`performance.spec.ts` runs `@local` only, not on previews.** The test plan ran every non-`@local` suite on the preview too. The lab numbers depend on where the browser and server run, and on a preview they'd include Vercel's network and cold starts, so the budgets would fail at random. The local production build in the E2E job is the controlled lab ADR-0043 asks for. The spec emulates a Pixel 7 in the `desktop-chromium` project, because throttling goes through the Chrome DevTools Protocol, and the other projects skip it.
7. **The invite page's crypto polyfill is gone.** The first run of `performance.spec.ts` measured 344 KB gzip of JS on `/invite`, over the 250 KB budget: the client component imported `parseInvitationLinkFragment` from `core/invitations/token.ts`, which imports `node:crypto`, so the build shipped a browser polyfill of it (since F-AUTH-INVITES). The token type, its guard and the link fragment functions moved to `core/invitations/link.ts`, which has no Node imports; `token.ts` keeps hashing and encoding and re-exports the rest, so server code is unchanged. `/invite` now loads 208 KB.

8. **The shell's header pieces moved to `src/app/_shell/`.** `ShellActions` renders the language and theme switches and, when signed in, `SignOutButton`, which moved there from `app/app/`; its `signOut` message moved from `staffHome` to a new `shell` namespace. The console's `Field` (`platform/_console/field.tsx`) stays, as a thin wrapper that translates a problem into a message around the `ui` `Field`.
9. **Two E2E expectations changed with the restyle**, beyond the renamed "Nazwa w linku" label: `platform.spec.ts` finds a suspended organization by its heading and the "Zawieszona" badge, which replaced the "<name> · Zawieszona" text. Each venue's suspend button is now named "Zawieś: <venue>" (`aria-label`), so a screen reader and a test can tell the table's buttons apart.
10. **Fixes the layout check found (step 9):** a `Card` may shrink inside a grid (`min-w-0`), so a wide table scrolls inside its card instead of widening the page; the `Table` wrapper is `relative`, so its visually hidden column header stays inside the scroll container; and `PageShell` lets long words wrap (`overflow-wrap: break-word`), which a pseudo-locale heading needed at 320 px. axe found nothing. `layout.spec.ts` skips the desktop project, since phones and the tablet are the narrow cases.
11. **(Superseded by deviation 15.) On a phone, the header of a signed-in screen wraps into three rows** (language, theme, sign out) under the wordmark. Nothing is cut off and the layout check passes, but it pushes the content down; the product owner judges it in the Stage 2 demo, and F-VENUE-LOCALES, which brings the first navigation shell, can fold the switches into a menu.
12. **The form and link components have other names than the Scope list.** `Checkbox` and `RadioGroup` became `Choice` (a native checkbox or radio with its label) and `Fieldset` (a group with its legend), since decision 3 keeps native controls and a group of choices is a fieldset; `Link` became `TextLink`, to avoid clashing with Next.js `Link`, which it wraps. `LiveMessage` (an always-present live region for form results) was added to `surface.tsx`.
13. **Dependencies beyond the Scope list:** `radix-ui` (decision 2, for `Slot` only), and `@formatjs/icu-messageformat-parser` moved from dev to runtime dependencies, because the pseudo-locale transforms the catalog on the server through `src/i18n/request.ts`. Lint time with the Tailwind rules (the step 4 measurement) stayed at about 5 s for the whole repository.

14. **Hover and pressed states, and a lighter type scale, after the product owner's review of PR #58.** DESIGN.md had no state colors, so the first version reused `primary-text` and `bg` for hover: barely visible, nothing in dark mode, and none on destructive buttons or the switches. Six state tokens (`primary-`, `danger-`, `surface-hover` and `-active`) now cover every button variant and the switch segments, with their pairs in the contrast test. The headings and controls looked heavy next to the shadcn/ui proportions: `h1` 30/36 and `h2` 20/28 at 600 with tighter tracking, `title` 16/24, `caption` 12/16, and a new `label` token (14/20, 500) for labels, buttons, switches and table row headers; table cells use `small`. Form fields stay at 16 px, since iOS zooms into smaller ones. Touch target heights (44, 48 and 56 px) are unchanged. DESIGN.md §3.2 and its decision log record the new values.

15. **The restyle the product owner approved on the [restyle canvas](https://claude.ai/artifact/46t98eizdPz9CjKc9uidT8) (2026-12-29), after a second review of PR #58.** The first restyle kept the cream page, orange buttons and pills, and its header wrapped into three rows on phones (deviation 11). The approved look follows the shadcn/ui proportions, mobile first:
    - **Tokens:** white and stone surfaces with a `subtle` background, a graphite `primary` for actions, the orange of the product brand as `accent` (the wordmark's dot, focus ring, eyebrows, and the default venue `brand`, so `BRAND_BACKGROUNDS` changed with the pages), `fg-secondary`, soft status backgrounds (`served-subtle`, `warning-subtle`, `danger-subtle`, `danger-border`), and `primary-text` removed. `border-input` is `#8F8984`, darker than the canvas' `#D6D3D1`, which fails WCAG 1.4.11 (3:1). Radii 6/8/12/16 px instead of pills, faint shadows, `h1` 24/32 (28/36 from `md` up), `h2` 16/24, hints and errors at `caption` 12/16.
    - **Sizes:** admin and operator controls are 44 px on phones and 36 px from `md` up, with 14 px text in fields; the staff dashboard sizes (48 and 56 px) stay for F-STAFF-DASHBOARD. DESIGN.md §3.2 and §4 record both.
    - **Shell:** the language and theme switches and sign out moved into a settings menu (a native `<dialog>`, a bottom sheet on phones), which resolves deviation 11 here rather than in F-VENUE-LOCALES. Signed in, a navigation row of its own sits under the header from `md` up (organizations, operator console, password) and the same links are in the menu on phones. `ShellActions` became `AppShell`; `/app` lost its "Operator console" button and "Change password" link to that navigation, and its heading is now "Your organizations" with the signed-in address below.
    - **Screens:** a `PageHeader` on every page; lists on phones and tables from `md` up for organizations and venues; the organization page split into tabs (venues, invitations, settings), with suspension in a danger box under settings ("Suspend organization"); the new-organization form in titled sections with a sticky action bar on phones and a "Cancel" link.
    - **Not built from the canvas:** the console's search and status filter and the "…" row menus, which have no function yet; the add-venue form stays visible instead of behind a dashed button.
    - **E2E:** the specs open the menu before switching language or theme or signing out (`openSettings` in `e2e/screens.ts`), click the tabs on the organization page, and find the signed-in landing by its new heading; the accessibility and layout checks cover the open menu as a screen of its own.

## Measured (step 10)
`performance.spec.ts` on the local production build, Pixel 7 emulation in Chromium, slow 4G (150 ms, 1.6 Mbit/s) and 4× CPU slowdown; three runs each on 2026-12-29, all within ±30 ms:

| Page | JS, gzip | LCP | CLS | Longest interaction |
|---|---|---|---|---|
| `/` | 206 KB | 0.57–0.58 s | 0 | ≤ 24 ms (theme switch) |
| `/login` | 207 KB | 0.58 s | 0 | ≤ 32 ms (typing the email) |
| `/invite` | 208 KB | 1.58–1.60 s | 0 | ≤ 16 ms (theme switch) |

Budgets: JS ≤ 250 KB, LCP ≤ 2.5 s, CLS ≤ 0.1, interaction ≤ 200 ms. `/invite` paints its largest element later because the invite flow renders after hydration: it reads the link's fragment, which only the browser has (ADR-0036). `tailwind-merge` (decision 2) is in these numbers.
