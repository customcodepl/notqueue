import { cn } from "./cn";
import {
  WORDMARK_DOT,
  WORDMARK_VIEWBOX,
  WORDMARK_WORD,
} from "./wordmark-paths";

/**
 * "notqueue." outlined from Inter 800 (public/brand/README.md), drawn inline
 * so it follows the theme: the letters in `fg`, the dot in `primary`. Size
 * it by height (e.g. `h-6 w-auto`).
 */
export function Wordmark({
  label,
  className,
}: {
  /** The accessible name; pass none when a link around it is named. */
  label?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox={WORDMARK_VIEWBOX}
      className={cn("w-auto", className)}
      {...(label
        ? { role: "img", "aria-label": label }
        : { "aria-hidden": true, focusable: false })}
    >
      <path className="fill-fg" d={WORDMARK_WORD} />
      <path className="fill-primary" d={WORDMARK_DOT} />
    </svg>
  );
}
