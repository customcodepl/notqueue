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
  - `button.tsx`: `Button` and `buttonVariants`: primary, secondary, ghost and destructive; sizes `customer` (44 px), `staff` (48 px, the default) and `primary` (56 px); `asChild` gives a link the button's look.
  - `field.tsx`: `Field`, a label with an optional hint and error, tied to its control by `aria-describedby`.
  - `input.tsx`: `Input`, `NativeSelect` (a native `<select>`, no JS), `Choice` (a native checkbox or radio with its label) and `Fieldset`.
  - `surface.tsx`: `Card`, `Alert` (an icon and words; errors are `role="alert"`) and `StatusBadge` (a status as a labelled chip, never color alone).
  - `table.tsx`: `Table`, `Th`, `Td`; the table scrolls sideways on narrow screens.
  - `text-link.tsx`: `TextLink`, a Next.js link in the product color.
  - `icon.tsx`: `Icon`, a Lucide icon at the DESIGN.md §3.3 sizes, decorative unless labelled.
- `wordmark.tsx` and `wordmark-paths.ts`: the "notqueue." wordmark drawn inline in `fg` and `primary` (`public/brand/README.md`).
- `brand-scope.tsx`: `BrandScope`, which sets the runtime `brand` token for a subtree from a venue's accent, adjusted for contrast in each mode (`core/design`, [ADR-0023](../../docs/adr/0023-venue-branding-logo-and-accent-color.md)).
- `theme-switch.tsx`: `ThemeSwitch`, system, light or dark, saved in the theme cookie.
- `page-shell.tsx`: `PageShell`, the frame of the staff, admin and operator screens: skip link, wordmark, actions, main content.
- `fonts/`: the subset Inter file, its licence, and how to rebuild it.
