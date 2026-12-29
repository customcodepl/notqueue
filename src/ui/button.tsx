import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";

import { cn } from "./cn";

/**
 * Buttons (DESIGN.md §3.2): 8 px corners, a 14 px label. The default size is
 * 44 px on phones and 36 px from `md` up, for admin and operator screens;
 * `customer` stays 44 px, `staff` 48 px and `primary` 56 px for the staff
 * dashboard; `icon` is a square of the default size. Labels wrap instead of
 * overflowing (§7).
 */
export const buttonVariants = cva(
  [
    "inline-flex items-center justify-center gap-2 rounded-md py-2",
    "text-center text-label transition-colors duration-150 ease-out",
    "disabled:pointer-events-none disabled:opacity-60",
  ],
  {
    variants: {
      variant: {
        primary:
          "bg-primary text-on-primary shadow-xs hover:bg-primary-hover active:bg-primary-active",
        secondary:
          "border border-border-input bg-surface text-fg shadow-xs hover:bg-surface-hover active:bg-surface-active",
        ghost: "text-fg hover:bg-surface-hover active:bg-surface-active",
        destructive:
          "bg-danger text-on-primary shadow-xs hover:bg-danger-hover active:bg-danger-active",
      },
      size: {
        default: "min-h-touch px-4 md:min-h-control",
        customer: "min-h-touch px-4",
        staff: "min-h-touch-staff px-6",
        primary: "min-h-touch-primary px-8 text-body-strong",
        icon: "size-touch shrink-0 p-0 md:size-control",
      },
    },
    defaultVariants: { variant: "primary", size: "default" },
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
