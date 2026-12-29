import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";

import { cn } from "./cn";

/**
 * Pill buttons (DESIGN.md §3.2). Sizes are the touch targets: `customer`
 * 44 px, `staff` 48 px (the default, also for admin), `primary` 56 px for
 * the main staff action. Labels wrap instead of overflowing (§7).
 */
export const buttonVariants = cva(
  [
    "inline-flex items-center justify-center gap-2 rounded-full px-6 py-2",
    "text-center text-body-strong transition-colors duration-150 ease-out",
    "disabled:pointer-events-none disabled:opacity-60",
  ],
  {
    variants: {
      variant: {
        primary: "bg-primary text-on-primary hover:bg-primary-text",
        secondary: "border border-border-input bg-surface text-fg hover:bg-bg",
        ghost: "text-primary-text underline-offset-4 hover:underline",
        destructive: "bg-danger text-on-primary",
      },
      size: {
        customer: "min-h-touch",
        staff: "min-h-touch-staff",
        primary: "min-h-touch-primary px-8 text-title",
      },
    },
    defaultVariants: { variant: "primary", size: "staff" },
  },
);

export type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    /** Render the child (e.g. a link) with the button's look. */
    asChild?: boolean;
  };

export function Button({
  className,
  variant,
  size,
  asChild = false,
  type,
  ...props
}: ButtonProps) {
  if (asChild) {
    return (
      <Slot.Root
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      />
    );
  }
  return (
    <button
      type={type ?? "button"}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
