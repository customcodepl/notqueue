import { CircleAlert, CircleCheck, Info } from "lucide-react";

import { cn } from "./cn";
import { Icon } from "./icon";

/** A card: borders before shadows (DESIGN.md §3.2). */
export function Card({ className, ...props }: React.ComponentProps<"section">) {
  return (
    <section
      className={cn(
        "flex min-w-0 flex-col gap-4 rounded-md border border-border bg-surface p-6",
        className,
      )}
      {...props}
    />
  );
}

// The class strings go through cn so the Tailwind lint checks them.
const ALERT_TONES = {
  error: { icon: CircleAlert, className: cn("border-danger text-danger") },
  success: { icon: CircleCheck, className: cn("border-served text-served") },
  info: { icon: Info, className: cn("border-border-input text-fg") },
} as const;

type AlertTone = keyof typeof ALERT_TONES;

function alertBox(tone: AlertTone, className?: string) {
  return cn(
    "flex items-start gap-3 rounded-sm border-2 bg-surface p-4 text-body",
    ALERT_TONES[tone].className,
    className,
  );
}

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
}: React.ComponentProps<"div"> & { tone: AlertTone }) {
  return (
    <div
      role={role ?? (tone === "error" ? "alert" : "status")}
      className={alertBox(tone, className)}
      {...props}
    >
      <Icon icon={ALERT_TONES[tone].icon} className="mt-1" />
      <div className="flex min-w-0 flex-col gap-2">{children}</div>
    </div>
  );
}

/**
 * A live region that is always in the page, so screen readers announce what
 * appears in it; it shows the message styled as an alert, and nothing when
 * empty. Use it for results of an action on the same page.
 */
export function LiveMessage({
  id,
  role,
  tone,
  children,
}: {
  id?: string;
  role: "alert" | "status";
  tone: AlertTone;
  children: React.ReactNode;
}) {
  const shown = children !== null && children !== undefined && children !== "";
  return (
    <div id={id} role={role}>
      {shown && (
        <div className={alertBox(tone)}>
          <Icon icon={ALERT_TONES[tone].icon} className="mt-1" />
          <div className="flex min-w-0 flex-col gap-2">{children}</div>
        </div>
      )}
    </div>
  );
}

const BADGE_TONES = {
  waiting: cn("border-waiting text-waiting"),
  served: cn("border-served text-served"),
  "no-show": cn("border-no-show text-no-show"),
  warning: cn("border-warning text-warning"),
  danger: cn("border-danger text-danger"),
  called: cn("border-called text-called"),
};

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
