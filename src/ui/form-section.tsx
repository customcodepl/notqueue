import { useId } from "react";

import { cn } from "./cn";

/**
 * A titled group of fields: the title and a description above the fields on
 * phones, beside them from `md` up, divided from the next section. The
 * fields are a group named by the title.
 */
export function FormSection({
  title,
  description,
  className,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section
      className={cn(
        "grid gap-4 border-b border-border pb-6 last:border-b-0 last:pb-0 md:grid-cols-3 md:gap-8",
        className,
      )}
    >
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-title`} className="text-h2 text-fg">
          {title}
        </h2>
        {description && (
          <p id={`${id}-description`} className="text-small text-muted">
            {description}
          </p>
        )}
      </div>
      <div
        role="group"
        aria-labelledby={`${id}-title`}
        aria-describedby={description ? `${id}-description` : undefined}
        className="flex min-w-0 flex-col gap-4 md:col-span-2"
      >
        {children}
      </div>
    </section>
  );
}

/**
 * A form's actions: a bar stuck to the bottom of the screen on phones, so
 * the main action stays in reach of the thumb, and a plain row at the end
 * from `md` up.
 */
export function FormActions({ children }: { children: React.ReactNode }) {
  return (
    <div className="sticky bottom-0 -mx-4 flex gap-2 border-t border-border bg-surface px-4 py-3 *:flex-1 md:static md:mx-0 md:justify-end md:border-0 md:bg-transparent md:p-0 md:*:flex-none">
      {children}
    </div>
  );
}
