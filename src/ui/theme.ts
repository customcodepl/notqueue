/**
 * The light/dark choice on staff, admin and operator screens (DESIGN.md §5),
 * kept per device in a cookie so the server renders the right mode: no flash
 * and no inline script (F-DESIGN-SYSTEM decision 6). No cookie means
 * "follow the system".
 */

export const THEME_COOKIE = "NOTQUEUE_THEME";

export const THEMES = ["light", "dark"] as const;

export type Theme = (typeof THEMES)[number];

/** A theme the user chose, or `undefined` for "follow the system". */
export function parseTheme(value: string | undefined): Theme | undefined {
  return THEMES.includes(value as Theme) ? (value as Theme) : undefined;
}
