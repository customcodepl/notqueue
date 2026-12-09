import { authorize, type Actor } from "@/core/authz/authorize";
import type { Permission } from "@/core/authz/permissions";
import type { VenueId } from "@/core/tenancy/ids";

import { ForbiddenError, NotFoundError } from "./errors";

/**
 * Throws unless `actor` may use `permission` (on `venueId`, when the action
 * is about one venue). Call it first in every use case that runs `runAs`.
 */
export function requirePermission(
  actor: Actor,
  permission: Permission,
  venueId?: VenueId,
): void {
  const result = authorize(actor, permission, venueId);
  if (result === "not_found") throw new NotFoundError();
  if (result === "forbidden") throw new ForbiddenError();
}
