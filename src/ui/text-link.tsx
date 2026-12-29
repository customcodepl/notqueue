import { ChevronLeft } from "lucide-react";
import Link from "next/link";

import { cn } from "./cn";
import { Icon } from "./icon";

/** A link in the text color, underlined, for text and navigation. */
export function TextLink({
  className,
  ...props
}: React.ComponentProps<typeof Link>) {
  return (
    <Link
      className={cn(
        "text-fg underline decoration-border-input underline-offset-4 transition-colors duration-150 ease-out hover:decoration-fg",
        className,
      )}
      {...props}
    />
  );
}

/** The link back to the page above, with an arrow, above a page's heading. */
export function BackLink({
  className,
  children,
  ...props
}: React.ComponentProps<typeof Link>) {
  return (
    <Link
      className={cn(
        "inline-flex min-h-touch items-center gap-1 self-start rounded-md text-label text-fg-secondary transition-colors duration-150 ease-out hover:text-fg md:min-h-control",
        className,
      )}
      {...props}
    >
      <Icon icon={ChevronLeft} size="small" />
      {children}
    </Link>
  );
}
