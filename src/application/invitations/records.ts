import type { AuditRecord } from "@/core/audit/audit-entry";
import type { DomainEvent } from "@/core/events/domain-event";
import type { Invitation } from "@/core/invitations/invitation";

// Audit entries and outbox events of invitations: IDs and enums only, never
// the address or the token (ADR-0034, ADR-0006).

export type InvitationVerb = "created" | "resent" | "revoked" | "accepted";

function terms(invitation: Invitation) {
  return {
    role: invitation.role,
    venueScope: invitation.venueScope.kind,
    venueCount:
      invitation.venueScope.kind === "all"
        ? 0
        : invitation.venueScope.venueIds.size,
  };
}

export function invitationAudit(
  invitation: Invitation,
  verb: InvitationVerb,
  extra: Record<string, string | boolean> = {},
): AuditRecord {
  return {
    action: `staff.invitation.${verb}`,
    target: { type: "invitation", id: invitation.id },
    payload: { ...terms(invitation), ...extra },
  };
}

export function invitationEvent(
  invitation: Invitation,
  verb: InvitationVerb,
): DomainEvent {
  return {
    type: `staff.invitation.${verb}`,
    orgId: invitation.orgId,
    aggregateType: "invitation",
    aggregateId: invitation.id,
    payload: terms(invitation),
  };
}

export function membershipCreatedEvent(
  invitation: Invitation,
  membershipId: string,
): DomainEvent {
  return {
    type: "staff.membership.created",
    orgId: invitation.orgId,
    aggregateType: "membership",
    aggregateId: membershipId,
    payload: { ...terms(invitation), invitationId: invitation.id },
  };
}
