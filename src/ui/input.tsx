import { ChevronDown } from "lucide-react";

import { cn } from "./cn";
import { Icon } from "./icon";

// Built with cn so the Tailwind lint checks these classes too.
const control = cn(
  "min-h-touch-staff w-full rounded-sm border border-border-input bg-surface",
  "px-4 py-2 text-body text-fg placeholder:text-muted",
  "aria-invalid:border-2 aria-invalid:border-danger",
  "disabled:opacity-60",
);

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn(control, className)} {...props} />;
}

/**
 * A native `<select>`: no JS, and phones open their own picker
 * (F-DESIGN-SYSTEM decision 3).
 */
export function NativeSelect({
  className,
  ...props
}: React.ComponentProps<"select">) {
  return (
    <div className="relative">
      <select
        className={cn(control, "appearance-none pr-12", className)}
        {...props}
      />
      <Icon
        icon={ChevronDown}
        className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-muted"
      />
    </div>
  );
}

/** A native checkbox or radio with its label, at the staff touch size. */
export function Choice({
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"input">, "type"> & {
  type: "checkbox" | "radio";
  children: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        "flex min-h-touch-staff items-center gap-3 text-body text-fg",
        className,
      )}
    >
      <input className="size-icon shrink-0 accent-primary" {...props} />
      <span>{children}</span>
    </label>
  );
}

/** A group of controls with its legend. */
export function Fieldset({
  legend,
  legendClassName,
  className,
  children,
  ...props
}: React.ComponentProps<"fieldset"> & {
  legend: React.ReactNode;
  legendClassName?: string;
}) {
  return (
    <fieldset className={cn("flex flex-col gap-2", className)} {...props}>
      <legend className={cn("mb-2 text-body-strong text-fg", legendClassName)}>
        {legend}
      </legend>
      {children}
    </fieldset>
  );
}
