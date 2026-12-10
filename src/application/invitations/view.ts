import type { Role } from "@/core/authz/role";
import {
  invitationState,
  type Invitation,
  type InvitationId,
} from "@/core/invitations/invitation";
import type { VenueId } from "@/core/tenancy/ids";

/** An invitation as an admin sees it. */
export interface InvitationView {
  readonly invitationId: InvitationId;
  /** PII, shown to the organization's admins only. */
  readonly email: string;
  readonly role: Role;
  readonly venueScope: "all" | "selected";
  readonly venueIds: readonly VenueId[];
  readonly expiresAt: Date;
  readonly expired: boolean;
  readonly createdAt: Date;
}

export function invitationView(
  invitation: Invitation,
  now: Date,
): InvitationView {
  return {
    invitationId: invitation.id,
    email: invitation.email,
    role: invitation.role,
    venueScope: invitation.venueScope.kind,
    venueIds:
      invitation.venueScope.kind === "all"
        ? []
        : [...invitation.venueScope.venueIds].sort(),
    expiresAt: invitation.expiresAt,
    expired: invitationState(invitation, now) === "expired",
    createdAt: invitation.createdAt,
  };
}
