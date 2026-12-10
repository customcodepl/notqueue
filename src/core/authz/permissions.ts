import type { Role } from "./role";

/**
 * Named capabilities, checked by use cases (ADR-0032). Never stored in the
 * database: a new capability is a new entry here and in `ROLE_PERMISSIONS`.
 */
export const PERMISSIONS = [
  /** See the organization and the venues in scope. */
  "org.read",
  /** See a venue's settings in scope. */
  "venue.read",
  /** Work a venue's queues: dashboard, call, serve, walk-ins. */
  "queue.operate",
  /** Change venue settings: languages, hours, contact fields, branding, QR. */
  "venue.configure",
  /** Create and change queues and service types. */
  "queue.configure",
  /** Invite staff, change roles and venue scope, disable members. */
  "staff.manage",
  /** See venue statistics. */
  "stats.read",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const STAFF_PERMISSIONS = [
  "org.read",
  "venue.read",
  "queue.operate",
] as const satisfies readonly Permission[];

/** The permission map: what each role may do. An admin may do everything. */
export const ROLE_PERMISSIONS: Readonly<Record<Role, ReadonlySet<Permission>>> =
  {
    admin: new Set(PERMISSIONS),
    staff: new Set(STAFF_PERMISSIONS),
  };

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}
