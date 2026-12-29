import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge that knows our theme (src/app/globals.css): without it,
 * `text-h1` (a size) and `text-fg` (a color) look like one group, and the
 * later class would drop the other.
 */
const merge = extendTailwindMerge<never, never>({
  extend: {
    theme: {
      text: [
        "display-xl",
        "display",
        "h1",
        "h2",
        "title",
        "body",
        "body-strong",
        "label",
        "small",
        "caption",
      ],
      color: [
        "bg",
        "surface",
        "fg",
        "muted",
        "border",
        "border-input",
        "primary",
        "on-primary",
        "primary-text",
        "brand",
        "on-brand",
        "called",
        "on-called",
        "waiting",
        "no-show",
        "served",
        "warning",
        "danger",
        "focus",
        "primary-hover",
        "primary-active",
        "danger-hover",
        "danger-active",
        "surface-hover",
        "surface-active",
      ],
      spacing: ["touch", "touch-staff", "touch-primary", "icon", "icon-lg"],
    },
  },
});

/** Joins class names; a later class wins over one of the same group. */
export function cn(...inputs: ClassValue[]): string {
  return merge(clsx(inputs));
}
