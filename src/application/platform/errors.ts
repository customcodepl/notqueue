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
