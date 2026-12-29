"use client";

import { useTranslations } from "next-intl";

import { Field as UiField } from "@/ui/field";

import type { FieldProblem } from "./field-errors";

// The ui Field with the console's field errors translated; the control
// comes from the caller so inputs and selects share it.
export function Field({
  problem,
  ...props
}: Omit<React.ComponentProps<typeof UiField>, "error"> & {
  problem: FieldProblem | undefined;
}) {
  const t = useTranslations("platform.fieldErrors");
  return <UiField {...props} error={problem && t(problem)} />;
}
