# ui

Presentation components and the design system in code (F-DESIGN-SYSTEM, [DESIGN.md](../../docs/DESIGN.md) §3): the font, the theme, and the base components built on shadcn/ui ([ADR-0024](../../docs/adr/0024-ui-foundation-shadcn-and-two-layer-tokens.md)). The design tokens themselves are CSS, in `src/app/globals.css`.

- **May import:** `core`, `i18n`.
- **Imported only by:** `app`. Components get data through props; they never call use cases, the API or `src/server`.
- Components use semantic tokens only (`bg-surface`, `text-fg`, `border-input`, ...); a test checks every token pair against its contrast target in both modes (`tokens.test.ts`, [ADR-0026](../../docs/adr/0026-accessibility-target-wcag-aa-plus-aaa-status-contrast.md)).

## Files
- `font.ts`: Inter through `next/font/local`, exposed as `--font-inter` ([ADR-0025](../../docs/adr/0025-self-hosted-fonts-and-ui-assets.md)).
- `theme.ts`: the theme cookie (`light`, `dark`, or none to follow the system) that the root layout turns into `data-theme` on `<html>` (DESIGN.md §5).
- `fonts/`: the subset Inter file, its licence, and how to rebuild it.
