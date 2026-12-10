/**
 * A member's role in one organization (ADR-0032). An admin can do everything
 * in every venue; staff work the queues of the venues in their scope.
 */
export const ROLES = ["admin", "staff"] as const;
export type Role = (typeof ROLES)[number];

export function isRole(value: unknown): value is Role {
  return ROLES.includes(value as Role);
}
