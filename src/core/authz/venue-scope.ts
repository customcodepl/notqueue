import type { VenueId } from "../tenancy/ids";
import type { Role } from "./role";

/**
 * The venues a member may work in (ADR-0032): every venue of the
 * organization, or only the selected ones. An empty selection means none,
 * never all.
 */
export type VenueScope =
  | { readonly kind: "all" }
  | { readonly kind: "selected"; readonly venueIds: ReadonlySet<VenueId> };

export const ALL_VENUES: VenueScope = { kind: "all" };

export function selectedVenues(venueIds: Iterable<VenueId>): VenueScope {
  return { kind: "selected", venueIds: new Set(venueIds) };
}

/** Whether a role may have `scope`: an admin always has every venue. */
export function isScopeAllowed(role: Role, scope: VenueScope): boolean {
  return role !== "admin" || scope.kind === "all";
}

export function includesVenue(scope: VenueScope, venueId: VenueId): boolean {
  return scope.kind === "all" || scope.venueIds.has(venueId);
}

/** The items whose venue is in `scope`, in their order. */
export function inScope<T>(
  scope: VenueScope,
  items: readonly T[],
  venueOf: (item: T) => VenueId,
): T[] {
  return items.filter((item) => includesVenue(scope, venueOf(item)));
}
