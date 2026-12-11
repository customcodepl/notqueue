// Days before a venue's customer PII is anonymized (F-GDPR-DATA), set per
// organization by the operator (F-PLATFORM-CONSOLE decision 3, ROADMAP
// question 7). The same range is a check constraint on
// `app.organizations.retention_days`.

declare const brand: unique symbol;

export type RetentionDays = number & { readonly [brand]: "RetentionDays" };

export const MIN_RETENTION_DAYS = 1;
export const MAX_RETENTION_DAYS = 365;
/** The database default for a new organization. */
export const DEFAULT_RETENTION_DAYS = 30 as RetentionDays;

export function isRetentionDays(value: unknown): value is RetentionDays {
  return (
    Number.isInteger(value) &&
    (value as number) >= MIN_RETENTION_DAYS &&
    (value as number) <= MAX_RETENTION_DAYS
  );
}
