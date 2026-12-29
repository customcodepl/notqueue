import { cn } from "./cn";

/** A table that scrolls sideways inside its card on narrow screens. */
export function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div className="relative overflow-x-auto rounded-md border border-border bg-surface">
      <table
        className={cn("w-full text-left text-small text-fg", className)}
        {...props}
      />
    </div>
  );
}

/** A column header, or with `scope="row"` the header cell of a row. */
export function Th({
  className,
  scope = "col",
  ...props
}: React.ComponentProps<"th">) {
  return (
    <th
      scope={scope}
      className={cn(
        "border-b border-border px-4 py-3",
        scope === "row"
          ? "align-top text-label [tbody>tr:last-child>&]:border-b-0"
          : "align-bottom text-caption text-muted",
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
        "border-b border-border px-4 py-3 align-top [tbody>tr:last-child>&]:border-b-0",
        className,
      )}
      {...props}
    />
  );
}
