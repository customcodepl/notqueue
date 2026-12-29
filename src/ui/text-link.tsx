import Link from "next/link";

import { cn } from "./cn";

/** A link in the product color, underlined, for text and navigation. */
export function TextLink({
  className,
  ...props
}: React.ComponentProps<typeof Link>) {
  return (
    <Link
      className={cn(
        "text-primary-text underline underline-offset-4 hover:no-underline",
        className,
      )}
      {...props}
    />
  );
}
