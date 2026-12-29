# Stage 2 demo: Design foundations

Run at the end of Stage 2 (see "Done when" in [ROADMAP.md](../ROADMAP.md#stage-2-design-foundations)). Each feature adds its steps; features that are not done yet have no steps here.

Steps marked _automated_ are checked by Playwright specs that run against every PR preview; they count as run when the "Preview E2E" status is green on the preview of the stage's last PR ([ADR-0020](../adr/0020-stage-demos-partly-automated-on-previews.md)). Run every other step by hand.

## Setup
- The preview of the stage's last PR, signed in to Vercel (Deployment Protection).
- An iPhone (Safari), an Android phone (Chrome) and a tablet; a laptop.
- Your staging operator account (in `app.platform_admins`, as in the Stage 1 demo) and the staging test user.
- Docker running, for the local checks (steps 4 and 5).

## Steps and expected results

### Design decisions and mockups (F-DESIGN-DECISIONS, F-DESIGN-MOCKUPS)
1. Open the decision log in [DESIGN.md](../DESIGN.md#decision-log).
   - **Expected:** every section of DESIGN.md has its **Decision** filled in; the log has the product owner's approval of the mockups (2026-11-20) with links to the approved versions.

### Design system in code (F-DESIGN-SYSTEM)
2. _Automated_ (`e2e/a11y.spec.ts`): axe with the WCAG 2.0, 2.1 and 2.2 A and AA rules on every Stage 1 screen, light and dark, on the desktop, phone and tablet profiles.
   - **Expected:** no violations. The operator screens run locally only (`@local`), in step 4.
3. _Automated_ (`e2e/layout.spec.ts`): every screen in Polish at 320 px and 390 px wide and on the tablet.
   - **Expected:** the page never scrolls sideways and no text is cut off. A table may scroll inside its card.
4. Locally: `pnpm db:start && pnpm db:migrate && pnpm e2e`.
   - **Expected:** everything passes, including the `@local` checks: axe and layout on the operator screens, layout in the pseudo-locale, and `e2e/performance.spec.ts`. The performance spec prints, for `/`, `/login` and `/invite`, JS ≤ 250 KB gzip, LCP ≤ 2.5 s, CLS ≤ 0.1 and the longest interaction ≤ 200 ms ([ADR-0043](../adr/0043-web-performance-budgets-checked-in-ci.md)).
5. Locally, add `className="bg-red-500 p-5"` to any element in `src/app/page.tsx` and run `pnpm lint`; then undo the change.
   - **Expected:** lint fails on both classes (`better-tailwindcss/no-unknown-classes`): only the DESIGN.md tokens exist.
6. In the CI run of the PR, open the "Checks" and "Build and E2E" jobs' logs.
   - **Expected:** "Checks" passes `src/ui/tokens.test.ts` (every token pair of DESIGN.md §3.2 meets its contrast target, light and dark) and `src/core/design/design.test.ts`; "Build and E2E" passes `a11y.spec.ts`, `layout.spec.ts` and `performance.spec.ts`.
7. On the iPhone and the Android phone, open `/` and `/login` on the preview, then sign in as the test user and open `/app`, "Zaproszenia" and, from the menu (☰), "Hasło".
   - **Expected:** every screen has the notqueue wordmark with its orange dot, Inter with Polish letters (ą, ę, ł, ż), and the menu button; the menu opens as a sheet from the bottom with the language, the theme, the navigation and "Wyloguj"; nothing is cut off or scrolls sideways. The screens follow the approved [restyle canvas](https://claude.ai/artifact/46t98eizdPz9CjKc9uidT8).
8. On the phone, open the menu, choose "Ciemny", reload, then "Systemowy" and switch the phone's own dark mode on and off.
   - **Expected:** dark stays after the reload, with no flash of the light theme while loading; with "Systemowy" the page follows the phone.
9. In the menu, choose "English", reload, then "Polski".
   - **Expected:** every text changes language and the choice stays after the reload.
10. On the tablet, in portrait and landscape, sign in as the operator and open "Konsola operatora" in the navigation row, "Nowa organizacja" and an organization's page with its tabs "Lokale", "Zaproszenia" and "Ustawienia"; then do the same on a phone.
    - **Expected:** on the tablet the organizations and the organization's venues are tables with column headers (name, "Nazwa w linku", time zone, status); on the phone they are lists, and "Anuluj" and "Utwórz organizację" stay at the bottom of the screen while the form scrolls. The venue form labels the slug "Nazwa w linku", with the hint and an example; suspending the organization is under "Ustawienia".
11. With VoiceOver on the iPhone, sign in; with TalkBack on the Android phone, create an organization as the operator and enter an invalid "Nazwa w linku" first.
    - **Expected:** every field is read with its label and hint; the error is announced and read with its field; the status badges and the buttons ("Zawieś: <venue>") say what they act on.
12. The product owner reviews the restyled screens from steps 7–10 against DESIGN.md.
    - **Expected:** approved, and recorded in the DESIGN.md decision log.
13. After the merge, on production, set the cookie `NOTQUEUE_PSEUDO_LOCALE=1` in the browser's developer tools and reload `/login`.
    - **Expected:** the page stays in Polish or English: production ignores the pseudo-locale.

## Runs
| Date | Result | Notes |
|---|---|---|
