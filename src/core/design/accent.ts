import { contrastRatio, fromOklch, parseHex, toHex, toOklch } from "./contrast";

/**
 * A venue's accent color, made safe for the runtime `brand` token
 * (ADR-0023): it is kept when it contrasts enough, and otherwise moved in
 * lightness, darker in light mode and lighter in dark mode, keeping its hue.
 * The brand never carries key status information, so AA is its target
 * (ADR-0026, F-DESIGN-SYSTEM decision 8).
 */

export type ThemeMode = "light" | "dark";

/**
 * The page and surface colors the brand sits on, per mode (DESIGN.md §3.2
 * `bg` and `surface`). A test checks them against `globals.css`.
 */
export const BRAND_BACKGROUNDS: Record<ThemeMode, readonly string[]> = {
  light: ["#fffbf5", "#ffffff"],
  dark: ["#1c1917", "#292524"],
};

/**
 * The label color on a brand fill, per mode, as `on-primary` in DESIGN.md
 * §3.2: white in light mode, the dark `fg` in dark mode. The accent moves
 * until its label reads, so a light accent gets darker in light mode rather
 * than switching to dark text, as in the approved mockups.
 */
export const BRAND_LABELS: Record<ThemeMode, string> = {
  light: "#ffffff",
  dark: "#1c1917",
};

/** Text on a brand fill (WCAG 1.4.3, AA). */
export const MIN_LABEL_CONTRAST = 4.5;
/** The brand fill against the page (WCAG 1.4.11, non-text contrast). */
export const MIN_BACKGROUND_CONTRAST = 3;

export type BrandColors = {
  /** The accent to use, `#rrggbb`. */
  brand: string;
  /** The label color on `brand`, `#rrggbb`. */
  onBrand: string;
  /** Whether `brand` differs from the accent that was given. */
  adjusted: boolean;
};

function meetsTargets(color: string, mode: ThemeMode): boolean {
  return (
    contrastRatio(color, BRAND_LABELS[mode]) >= MIN_LABEL_CONTRAST &&
    BRAND_BACKGROUNDS[mode].every(
      (background) =>
        contrastRatio(color, background) >= MIN_BACKGROUND_CONTRAST,
    )
  );
}

const LIGHTNESS_STEP = 0.005;

/**
 * `brand` and `onBrand` for an accent given as `#rgb` or `#rrggbb`. Throws
 * `InvalidColorError` for anything else.
 */
export function adjustAccent(accent: string, mode: ThemeMode): BrandColors {
  const original = toHex(parseHex(accent));
  if (meetsTargets(original, mode)) {
    return { brand: original, onBrand: BRAND_LABELS[mode], adjusted: false };
  }

  const start = toOklch(parseHex(original));
  const direction = mode === "light" ? -1 : 1;
  for (
    let l = start.l + direction * LIGHTNESS_STEP;
    l >= 0 && l <= 1;
    l += direction * LIGHTNESS_STEP
  ) {
    const candidate = toHex(fromOklch({ ...start, l }));
    if (meetsTargets(candidate, mode)) {
      return { brand: candidate, onBrand: BRAND_LABELS[mode], adjusted: true };
    }
  }

  // Unreachable for these backgrounds: black (light) and white (dark) pass.
  const fallback = mode === "light" ? "#000000" : "#ffffff";
  return { brand: fallback, onBrand: BRAND_LABELS[mode], adjusted: true };
}
