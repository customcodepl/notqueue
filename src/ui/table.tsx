import { cn } from "./cn";

/**
 * A table in a bordered box with a subtle header row; it scrolls sideways
 * on narrow screens. Lists suit phones better: show tables from `md` up.
 */
export function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div className="relative overflow-x-auto rounded-lg border border-border bg-surface shadow-xs">
      <table
        className={cn(
          "w-full text-left text-small text-fg [&_tbody_tr]:transition-colors [&_tbody_tr]:hover:bg-surface-hover [&_thead]:bg-subtle",
          className,
        )}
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
        "border-b border-border px-4",
        scope === "row"
          ? "py-3 align-middle text-label [tbody>tr:last-child>&]:border-b-0"
          : "py-2 align-bottom text-caption font-medium text-muted",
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
        "border-b border-border px-4 py-3 align-middle [tbody>tr:last-child>&]:border-b-0",
        className,
      )}
      {...props}
    />
  );
}
