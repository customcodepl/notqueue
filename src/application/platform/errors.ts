// Failures of the platform module (ADR-0039). The API maps
// NotAPlatformAdminError to 404 `not_found`, so a caller who isn't an
// operator learns nothing about the console.

/** An operator actor's user isn't in `platform_admins`. */
export class NotAPlatformAdminError extends Error {
  constructor() {
    super("Not a platform admin");
    this.name = "NotAPlatformAdminError";
  }
}

/** Another venue, in any organization, has the slug: 409 `venue_slug_taken`. */
export class VenueSlugTakenError extends Error {
  constructor() {
    super("Venue slug taken");
    this.name = "VenueSlugTakenError";
  }
}

/** A field of an operator request, as the API names it in `errors[].path`. */
export type TenantField =
  | "name"
  | "slug"
  | "timezone"
  | "retentionDays"
  | "venue.name"
  | "venue.slug"
  | "venue.timezone"
  | "admin.email";

export type TenantFieldProblem =
  | "blank"
  | "too_long"
  | "invalid_slug"
  | "invalid_time_zone"
  | "out_of_range"
  | "invalid_email";

/** One or more fields are invalid: 400 `validation_failed`, one error per field. */
export class InvalidTenantError extends Error {
  constructor(
    readonly errors: readonly {
      readonly field: TenantField;
      readonly problem: TenantFieldProblem;
    }[],
  ) {
    super(
      `Invalid request: ${errors.map((e) => `${e.field} ${e.problem}`).join(", ")}`,
    );
    this.name = "InvalidTenantError";
  }
}
