import { cn } from "./cn";

/** A table that scrolls sideways inside its card on narrow screens. */
export function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div className="overflow-x-auto rounded-md border border-border bg-surface">
      <table
        className={cn("w-full text-left text-body text-fg", className)}
        {...props}
      />
    </div>
  );
}

export function Th({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      scope="col"
      className={cn(
        "border-b border-border px-4 py-3 align-bottom text-caption text-muted",
        className,
      )}
      {...props}
    />
  );
}

export function Td({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      className={cn(
        "border-b border-border px-4 py-3 align-top [tr:last-child>&]:border-b-0",
        className,
      )}
      {...props}
    />
  );
}
