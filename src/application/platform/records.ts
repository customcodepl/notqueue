import type { PlatformAuditRecord } from "@/core/audit/audit-entry";
import type {
  DomainEvent,
  EventPayloadValue,
} from "@/core/events/domain-event";
import type { OrgId, VenueId } from "@/core/tenancy/ids";

// Audit entries and outbox events of the operator console: IDs, enums and
// numbers only, never a name (ADR-0034, ADR-0035).

export type OrganizationVerb =
  "created" | "suspended" | "reactivated" | "retention_changed";

export type VenueVerb = "created" | "suspended" | "reactivated";

type Payload = { readonly [key: string]: EventPayloadValue };

export function organizationAudit(
  orgId: OrgId,
  verb: OrganizationVerb | "viewed",
  payload?: Payload,
): PlatformAuditRecord {
  return {
    orgId,
    action: `platform.organization.${verb}`,
    target: { type: "organization", id: orgId },
    ...(payload ? { payload } : {}),
  };
}

/** The operator's list of every organization: platform-wide, no target ID. */
export const organizationsListed: PlatformAuditRecord = {
  orgId: null,
  action: "platform.organization.listed",
  target: { type: "organization" },
};

export function venueAudit(
  orgId: OrgId,
  venueId: VenueId,
  verb: VenueVerb | "viewed",
): PlatformAuditRecord {
  return {
    orgId,
    action: `platform.venue.${verb}`,
    target: { type: "venue", id: venueId },
  };
}

export function organizationEvent(
  orgId: OrgId,
  verb: OrganizationVerb,
  payload: Payload = {},
): DomainEvent {
  return {
    type: `tenancy.organization.${verb}`,
    orgId,
    aggregateType: "organization",
    aggregateId: orgId,
    payload,
  };
}

export function venueEvent(
  orgId: OrgId,
  venueId: VenueId,
  verb: VenueVerb,
): DomainEvent {
  return {
    type: `tenancy.venue.${verb}`,
    orgId,
    aggregateType: "venue",
    aggregateId: venueId,
    payload: {},
  };
}
