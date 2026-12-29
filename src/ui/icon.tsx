import type { LucideIcon } from "lucide-react";

import { cn } from "./cn";

/**
 * A Lucide icon at the DESIGN.md §3.3 sizes: 16 px next to 12–14 px text,
 * 20 px next to body text, 24 px on large buttons, 2 px stroke, in the color of the text beside it. Decorative
 * unless it has a label; primary actions always carry text as well.
 */
export function Icon({
  icon: Glyph,
  size = "text",
  label,
  className,
}: {
  icon: LucideIcon;
  size?: "small" | "text" | "button";
  label?: string;
  className?: string;
}) {
  return (
    <Glyph
      strokeWidth={2}
      className={cn(
        "shrink-0",
        size === "small"
          ? "size-icon-sm"
          : size === "text"
            ? "size-icon"
            : "size-icon-lg",
        className,
      )}
      {...(label
        ? { role: "img", "aria-label": label }
        : { "aria-hidden": true, focusable: false })}
    />
  );
}
