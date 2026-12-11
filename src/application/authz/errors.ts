// Authorization failures (ADR-0032, ADR-0033). Use cases throw them; the API
// maps NotAMemberError and NotFoundError to 404 `not_found`, ForbiddenError
// to 403 `forbidden`, OrganizationSuspendedError to 403
// `organization_suspended` (ADR-0041). None carries an ID or other detail
// for the client.

/** The user has no active membership in the organization. */
export class NotAMemberError extends Error {
  constructor() {
    super("Not an active member of the organization");
    this.name = "NotAMemberError";
  }
}

/** The target doesn't exist or is outside the actor's venue scope. */
export class NotFoundError extends Error {
  constructor() {
    super("Not found");
    this.name = "NotFoundError";
  }
}

/** The actor sees the target, but their role lacks the permission. */
export class ForbiddenError extends Error {
  constructor() {
    super("Permission denied");
    this.name = "ForbiddenError";
  }
}

/** The user is a member, but the organization is suspended (ADR-0041). */
export class OrganizationSuspendedError extends Error {
  constructor() {
    super("The organization is suspended");
    this.name = "OrganizationSuspendedError";
  }
}
