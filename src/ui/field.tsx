import { CircleAlert } from "lucide-react";

import { Icon } from "./icon";

/**
 * A labelled control with an optional hint and its error below, tied by
 * `aria-describedby`. The control comes from the caller, so inputs and
 * selects share it; the error is already translated.
 */
export function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  children: (props: {
    id: string;
    "aria-invalid": boolean;
    "aria-describedby": string | undefined;
  }) => React.ReactNode;
}) {
  const describedBy =
    [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") ||
    undefined;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-body-strong text-fg">
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="text-small text-muted">
          {hint}
        </p>
      )}
      {children({
        id,
        "aria-invalid": Boolean(error),
        "aria-describedby": describedBy,
      })}
      {error && (
        <p
          id={`${id}-error`}
          className="flex items-start gap-2 text-small text-danger"
        >
          <Icon icon={CircleAlert} />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
