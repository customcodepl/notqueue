import { CircleAlert, CircleCheck, Info } from "lucide-react";

import { cn } from "./cn";
import { Icon } from "./icon";

/** A card: borders before shadows (DESIGN.md §3.2). */
export function Card({ className, ...props }: React.ComponentProps<"section">) {
  return (
    <section
      className={cn(
        "flex flex-col gap-4 rounded-md border border-border bg-surface p-6",
        className,
      )}
      {...props}
    />
  );
}

const ALERT_TONES = {
  error: { icon: CircleAlert, className: "border-danger text-danger" },
  success: { icon: CircleCheck, className: "border-served text-served" },
  info: { icon: Info, className: "border-border-input text-fg" },
} as const;

/**
 * A message with an icon and a word, never color alone. Errors are
 * `role="alert"`, the others `role="status"`, unless the caller says
 * otherwise.
 */
export function Alert({
  tone,
  className,
  children,
  role,
  ...props
}: React.ComponentProps<"div"> & { tone: keyof typeof ALERT_TONES }) {
  const { icon, className: toneClass } = ALERT_TONES[tone];
  return (
    <div
      role={role ?? (tone === "error" ? "alert" : "status")}
      className={cn(
        "flex items-start gap-3 rounded-sm border-2 bg-surface p-4 text-body",
        toneClass,
        className,
      )}
      {...props}
    >
      <Icon icon={icon} className="mt-1" />
      <div className="flex min-w-0 flex-col gap-2">{children}</div>
    </div>
  );
}

const BADGE_TONES = {
  waiting: "border-waiting text-waiting",
  served: "border-served text-served",
  "no-show": "border-no-show text-no-show",
  warning: "border-warning text-warning",
  danger: "border-danger text-danger",
  called: "border-called text-called",
} as const;

/** A status as a labelled chip: the word carries it, the color helps. */
export function StatusBadge({
  tone,
  className,
  ...props
}: React.ComponentProps<"span"> & { tone: keyof typeof BADGE_TONES }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border-2 px-3 text-caption",
        BADGE_TONES[tone],
        className,
      )}
      {...props}
    />
  );
}
