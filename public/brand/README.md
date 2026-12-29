# Brand assets

The product brand, direction B "warm signal" ([F-DESIGN-MOCKUPS](../../docs/features/F-DESIGN-MOCKUPS/plan.md#product-brand-chosen-2026-11-19)).

- `notqueue-mark.svg`: the mark, a disc with three bars that get shorter (a queue that moves).
- `notqueue-wordmark.svg`: "notqueue." outlined from Inter 4.1 at weight 800 with -0.04em letter spacing, as in the [design system reference](https://claude.ai/artifact/9697Y5HQEFTNeRETjUBkg1); the letters in `fg` (`#1C1917`), the dot in `primary` (`#C2410C`). The app draws the same paths inline (`src/ui/wordmark.tsx`, `src/ui/wordmark-paths.ts`), colored by the theme.

The wordmark was outlined once (F-DESIGN-SYSTEM decision 5): HarfBuzz (`uharfbuzz`) shapes the text with kerning at `wght` 800 and `opsz` 14 on `InterVariable.ttf` from the release in [`src/ui/fonts/README.md`](../../src/ui/fonts/README.md), each glyph advance is reduced by 0.04 em, and `fontTools`' `SVGPathPen` draws the outlines, rounded to whole font units.
