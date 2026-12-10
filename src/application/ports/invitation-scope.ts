import type { AuditLog } from "./audit-log";
import type { EventOutbox } from "./event-outbox";
import type {
  InvitationRepository,
  MembershipWriter,
  OrganizationRepository,
  VenueRepository,
} from "./tenant-unit-of-work";

/**
 * One organization's invitations, as the shared invitation core needs them
 * (F-PLATFORM-CONSOLE decision 5). A member's tenant transaction (`runAs`)
 * provides it, and so does the operator's per-organization scope in a
 * platform transaction; every repository is limited to that organization,
 * and `audit` records entries in it by the transaction's actor.
 */
export interface InvitationScope {
  readonly organization: OrganizationRepository;
  readonly venues: VenueRepository;
  readonly invitations: InvitationRepository;
  readonly memberships: Pick<MembershipWriter, "findByUser">;
  readonly outbox: EventOutbox;
  readonly audit: AuditLog;
}
