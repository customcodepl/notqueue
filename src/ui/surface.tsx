import { CircleAlert, CircleCheck, Info } from "lucide-react";

import { cn } from "./cn";
import { Icon } from "./icon";

/**
 * A card: a border with a faint shadow, 12 px corners, 16 px padding on
 * phones and 24 px from `md` up (DESIGN.md §3.2).
 */
export function Card({ className, ...props }: React.ComponentProps<"section">) {
  return (
    <section
      className={cn(
        "flex min-w-0 flex-col gap-4 rounded-lg border border-border bg-surface p-4 shadow-xs md:p-6",
        className,
      )}
      {...props}
    />
  );
}

// The class strings go through cn so the Tailwind lint checks them.
const ALERT_TONES = {
  error: {
    icon: CircleAlert,
    className: cn("border-danger-border bg-danger-subtle text-danger"),
  },
  success: {
    icon: CircleCheck,
    className: cn("border-border bg-served-subtle text-served"),
  },
  info: { icon: Info, className: cn("border-border bg-subtle text-fg") },
} as const;

type AlertTone = keyof typeof ALERT_TONES;

function alertBox(tone: AlertTone, className?: string) {
  return cn(
    "flex items-start gap-3 rounded-md border px-4 py-3 text-small",
    ALERT_TONES[tone].className,
    className,
  );
}

function AlertBody({
  tone,
  children,
}: {
  tone: AlertTone;
  children: React.ReactNode;
}) {
  return (
    <>
      <span className="flex min-h-icon shrink-0 items-center">
        <Icon icon={ALERT_TONES[tone].icon} size="small" />
      </span>
      <div className="flex min-w-0 flex-col gap-2">{children}</div>
    </>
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
      <AlertBody tone={tone}>{children}</AlertBody>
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
          <AlertBody tone={tone}>{children}</AlertBody>
        </div>
      )}
    </div>
  );
}

const BADGE_TONES = {
  waiting: { box: cn("bg-surface-hover text-waiting"), dot: cn("bg-waiting") },
  served: { box: cn("bg-served-subtle text-served"), dot: cn("bg-served") },
  "no-show": {
    box: cn("bg-surface-hover text-no-show"),
    dot: cn("bg-no-show"),
  },
  warning: {
    box: cn("bg-warning-subtle text-warning"),
    dot: cn("bg-warning"),
  },
  danger: { box: cn("bg-danger-subtle text-danger"), dot: cn("bg-danger") },
  called: { box: cn("bg-called text-on-called"), dot: cn("bg-on-called") },
};

/**
 * A status as a soft chip with a dot: the word carries it, the color helps.
 */
export function StatusBadge({
  tone,
  className,
  children,
  ...props
}: React.ComponentProps<"span"> & { tone: keyof typeof BADGE_TONES }) {
  return (
    <span
      className={cn(
        "inline-flex min-h-icon items-center gap-1 rounded-sm px-2 text-caption font-medium",
        BADGE_TONES[tone].box,
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn("size-dot shrink-0 rounded-full", BADGE_TONES[tone].dot)}
      />
      {children}
    </span>
  );
}
