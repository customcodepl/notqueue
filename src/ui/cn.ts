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
        "h1-lg",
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
        "subtle",
        "fg",
        "fg-secondary",
        "muted",
        "border",
        "border-input",
        "primary",
        "on-primary",
        "primary-hover",
        "primary-active",
        "accent",
        "brand",
        "on-brand",
        "called",
        "on-called",
        "waiting",
        "no-show",
        "served",
        "served-subtle",
        "warning",
        "warning-subtle",
        "danger",
        "danger-subtle",
        "danger-border",
        "danger-hover",
        "danger-active",
        "focus",
        "surface-hover",
        "surface-active",
        "scrim",
      ],
      spacing: [
        "touch",
        "touch-staff",
        "touch-primary",
        "control",
        "bar",
        "dot",
        "icon-sm",
        "icon",
        "icon-lg",
      ],
    },
  },
});

/** Joins class names; a later class wins over one of the same group. */
export function cn(...inputs: ClassValue[]): string {
  return merge(clsx(inputs));
}
