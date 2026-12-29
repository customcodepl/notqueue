import type { CSSProperties } from "react";

import { adjustAccent } from "@/core/design/accent";

/**
 * Sets the runtime `brand` token for a subtree from a venue's accent,
 * adjusted for contrast in each mode (ADR-0023). Both variants go in, and
 * globals.css picks the one for the current mode. Without an accent the
 * product default applies. Status colors never take the brand.
 */
export function BrandScope({
  accent,
  children,
}: {
  /** `#rgb` or `#rrggbb`; validated where it is entered (F-VENUE-BRANDING). */
  accent: string | undefined;
  children: React.ReactNode;
}) {
  if (!accent) return children;
  const light = adjustAccent(accent, "light");
  const dark = adjustAccent(accent, "dark");
  const style = {
    "--brand-light": light.brand,
    "--on-brand-light": light.onBrand,
    "--brand-dark": dark.brand,
    "--on-brand-dark": dark.onBrand,
  } as CSSProperties;
  return (
    <div data-brand-scope="" className="contents" style={style}>
      {children}
    </div>
  );
}
