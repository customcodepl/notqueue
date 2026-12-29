# ui

Presentation components and the design system in code (F-DESIGN-SYSTEM, [DESIGN.md](../../docs/DESIGN.md) §3): the font, the theme, and the base components built on shadcn/ui ([ADR-0024](../../docs/adr/0024-ui-foundation-shadcn-and-two-layer-tokens.md)). The design tokens themselves are CSS, in `src/app/globals.css`.

- **May import:** `core`, `i18n`.
- **Imported only by:** `app`. Components get data through props; they never call use cases, the API or `src/server`.
- Components use semantic tokens only (`bg-surface`, `text-fg`, `border-input`, ...); a test checks every token pair against its contrast target in both modes (`tokens.test.ts`, [ADR-0026](../../docs/adr/0026-accessibility-target-wcag-aa-plus-aaa-status-contrast.md)).

## Files
- `font.ts`: Inter through `next/font/local`, exposed as `--font-inter` ([ADR-0025](../../docs/adr/0025-self-hosted-fonts-and-ui-assets.md)).
- `theme.ts`: the theme cookie (`light`, `dark`, or none to follow the system) that the root layout turns into `data-theme` on `<html>` (DESIGN.md §5).
- `cn.ts`: joins class names with `tailwind-merge`, configured with our theme so a text size and a text color don't cancel out.
- Components, copied from shadcn/ui and adapted to the tokens (F-DESIGN-SYSTEM decisions 2 and 3):
  - `button.tsx`: `Button` and `buttonVariants`: primary, secondary, ghost and destructive; sizes `default` (44 px on phones, 36 px from `md` up, for admin and operator screens), `customer` (44 px), `staff` (48 px), `primary` (56 px) and `icon` (a square of the default size); `asChild` gives a link the button's look.
  - `field.tsx`: `Field`, a label with its control, then an optional hint and error, tied to the control by `aria-describedby`.
  - `form-section.tsx`: `FormSection`, a titled and described group of fields, beside its title from `md` up, and `FormActions`, a form's buttons in a bar stuck to the bottom on phones.
  - `input.tsx`: `Input`, `NativeSelect` (a native `<select>`, no JS), `Choice` (a native checkbox or radio with its label) and `Fieldset`.
  - `surface.tsx`: `Card`, `Alert` and `LiveMessage` (an icon and words on a soft background; errors are `role="alert"`) and `StatusBadge` (a status as a soft chip with a dot and a word, never color alone).
  - `table.tsx`: `Table`, `Th`, `Td`; the table scrolls sideways on narrow screens, but screens show lists on phones and tables from `md` up.
  - `tabs.tsx`: `Tabs`, the WAI-ARIA tabs pattern with arrow-key navigation; hidden panels stay mounted.
  - `text-link.tsx`: `TextLink`, an underlined Next.js link in the text color, and `BackLink`, the link back above a page's heading.
  - `icon.tsx`: `Icon`, a Lucide icon at the DESIGN.md §3.3 sizes, decorative unless labelled.
- `wordmark.tsx` and `wordmark-paths.ts`: the "notqueue." wordmark drawn inline in `fg` and `accent` (`public/brand/README.md`).
- `brand-scope.tsx`: `BrandScope`, which sets the runtime `brand` token for a subtree from a venue's accent, adjusted for contrast in each mode (`core/design`, [ADR-0023](../../docs/adr/0023-venue-branding-logo-and-accent-color.md)).
- `theme-switch.tsx`: `ThemeSwitch`, system, light or dark as a segmented control, saved in the theme cookie.
- `settings-menu.tsx`: `SettingsMenu`, a native modal `<dialog>`: a bottom sheet on phones and a panel under the header from `md` up, and `MenuSection`, a titled group inside it.
- `page-shell.tsx`: `PageShell`, the frame of the staff, admin and operator screens: skip link, a header row with the wordmark and the caller's menu, a navigation row of its own from `md` up, and the main content; `PageHeader`, a page's back link, eyebrow, heading, description and actions.
- `fonts/`: the subset Inter file, its licence, and how to rebuild it.
