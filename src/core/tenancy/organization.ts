// Names entered by the operator (F-PLATFORM-CONSOLE). Business data, not
// PII; they still stay out of audit and outbox payloads.

/** Longest organization or venue name, after trimming. */
export const MAX_NAME_LENGTH = 120;

export type NameProblem = "blank" | "too_long";

/** The trimmed name, or why it is refused. */
export function checkName(
  value: string,
):
  | { readonly ok: true; readonly name: string }
  | { readonly ok: false; readonly problem: NameProblem } {
  const name = value.trim();
  if (name === "") return { ok: false, problem: "blank" };
  if ([...name].length > MAX_NAME_LENGTH) {
    return { ok: false, problem: "too_long" };
  }
  return { ok: true, name };
}
