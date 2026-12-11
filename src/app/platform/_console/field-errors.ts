import type { ApiCallResult } from "../../_auth/api-client";

// Field errors of the operator routes: `validation_failed` names each field
// as `body.<field>` with one of these problems (F-PLATFORM-CONSOLE).

export const FIELD_PROBLEMS = [
  "blank",
  "too_long",
  "invalid_slug",
  "invalid_time_zone",
  "out_of_range",
  "invalid_email",
] as const;

export type FieldProblem = (typeof FIELD_PROBLEMS)[number];

export type FieldErrors = Partial<Record<string, FieldProblem>>;

/** The problem of each field, keyed by its body path (`venue.slug`). */
export function fieldErrorsOf(
  result: Extract<ApiCallResult, { ok: false }>,
): FieldErrors {
  if (result.code !== "validation_failed") return {};
  const errors: FieldErrors = {};
  for (const { path, code } of result.errors) {
    if (!path.startsWith("body.")) continue;
    if (!(FIELD_PROBLEMS as readonly string[]).includes(code)) continue;
    errors[path.slice("body.".length)] = code as FieldProblem;
  }
  return errors;
}

export function hasFieldErrors(errors: FieldErrors): boolean {
  return Object.keys(errors).length > 0;
}
