"use client";

import { useTranslations } from "next-intl";

import type { FieldProblem } from "./field-errors";

// A labelled control with its error below, tied by aria-describedby; the
// control comes from the caller so inputs and selects share it.
export function Field({
  id,
  label,
  hint,
  problem,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  problem: FieldProblem | undefined;
  children: (props: {
    id: string;
    "aria-invalid": boolean;
    "aria-describedby": string | undefined;
  }) => React.ReactNode;
}) {
  const t = useTranslations("platform.fieldErrors");
  const describedBy =
    [hint && `${id}-hint`, problem && `${id}-error`]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id}>{label}</label>
      {hint && <p id={`${id}-hint`}>{hint}</p>}
      {children({
        id,
        "aria-invalid": problem !== undefined,
        "aria-describedby": describedBy,
      })}
      {problem && <p id={`${id}-error`}>{t(problem)}</p>}
    </div>
  );
}
