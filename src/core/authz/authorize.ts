import type { UserId } from "../auth/identity";
import type { OrgId, VenueId } from "../tenancy/ids";
import { hasPermission, type Permission } from "./permissions";
import type { Role } from "./role";
import { includesVenue, type VenueScope } from "./venue-scope";

/** A signed-in user acting through their active membership in one organization. */
export interface Actor {
  readonly userId: UserId;
  readonly orgId: OrgId;
  readonly role: Role;
  readonly venueScope: VenueScope;
}

/**
 * - `ok`: allowed.
 * - `not_found`: the venue is outside the actor's scope; answered like a
 *   venue that doesn't exist, so it isn't confirmed (ADR-0033).
 * - `forbidden`: the actor sees the target but the role lacks the permission.
 */
export type AuthorizationResult = "ok" | "not_found" | "forbidden";

/**
 * Whether `actor` may use `permission`, on `venueId` when the action is about
 * one venue. The scope is checked first, so a venue outside it is never
 * reported as forbidden.
 */
export function authorize(
  actor: Actor,
  permission: Permission,
  venueId?: VenueId,
): AuthorizationResult {
  if (venueId !== undefined && !includesVenue(actor.venueScope, venueId)) {
    return "not_found";
  }
  return hasPermission(actor.role, permission) ? "ok" : "forbidden";
}
