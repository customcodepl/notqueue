import type { UserId } from "../auth/identity";
import type { EventPayloadValue } from "../events/domain-event";
import { isUuid, type OrgId } from "../tenancy/ids";

/**
 * Who did something recorded in the audit log (ADR-0034):
 * - `member`: a signed-in member of the organization, acting through `runAs`;
 * - `operator`: a platform operator, through the platform unit of work;
 * - `system`: a scheduled job, named by `job` (e.g. `retention-sweep`).
 */
export type AuditActor =
  | { readonly kind: "member"; readonly userId: UserId }
  | { readonly kind: "operator"; readonly userId: UserId }
  | { readonly kind: "system"; readonly job: string };

/** The actors of platform transactions (ADR-0035): never a member. */
export type PlatformAuditActor = Exclude<AuditActor, { kind: "member" }>;

/** What an action was about: a snake-case type and, usually, its ID. */
export interface AuditTarget {
  readonly type: string;
  readonly id?: string;
}

/**
 * One action, as a use case records it. The actor, the organization of a
 * tenant transaction and the time are added by the unit of work and the
 * database, never by the use case.
 *
 * No PII: the payload carries only IDs, enums, numbers and booleans, as the
 * outbox's does. Never a name, email address, phone number or free text.
 */
export interface AuditRecord {
  /** Dotted, `<area>.<object>.<past-tense verb>`, e.g. `staff.membership.disabled`. */
  readonly action: string;
  readonly target: AuditTarget;
  readonly payload?: { readonly [key: string]: EventPayloadValue };
}

/** A platform action also names the organization it touched, or null for a platform-wide one. */
export interface PlatformAuditRecord extends AuditRecord {
  readonly orgId: OrgId | null;
}

const ACTION = /^[a-z_]+(\.[a-z_]+){2}$/;
const TARGET_TYPE = /^[a-z]+(_[a-z]+)*$/;
const JOB = /^[a-z]+(-[a-z]+)*$/;

export function isAuditAction(value: string): boolean {
  return ACTION.test(value);
}

/** Throws a `TypeError` for a record the audit log must not store. */
export function assertAuditRecord(record: AuditRecord): void {
  if (!isAuditAction(record.action)) {
    throw new TypeError(
      `Audit action must be <area>.<object>.<verb>: ${record.action}`,
    );
  }
  if (!TARGET_TYPE.test(record.target.type)) {
    throw new TypeError(
      `Audit target type must be snake_case: ${record.target.type}`,
    );
  }
  if (record.target.id !== undefined && !isUuid(record.target.id)) {
    throw new TypeError("Audit target ID must be a UUID");
  }
}

/** Throws a `TypeError` for a system job name that isn't kebab-case. */
export function assertAuditActor(actor: AuditActor): void {
  if (actor.kind === "system" && !JOB.test(actor.job)) {
    throw new TypeError(`System job name must be kebab-case: ${actor.job}`);
  }
}
