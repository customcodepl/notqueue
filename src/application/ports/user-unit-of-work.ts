import type { Profile, UserId } from "@/core/auth/identity";
import type { Role } from "@/core/authz/role";
import type { LocalizedText } from "@/core/i18n/localized-text";
import type { OrgId, VenueId } from "@/core/tenancy/ids";
import type { RecordStatus } from "@/core/tenancy/venue";

/** The signed-in user's own profile; RLS limits it to that user (ADR-0030). */
export interface ProfileRepository {
  get(): Promise<Profile | null>;
  /** Creates the profile if it doesn't exist yet and returns it. */
  ensure(): Promise<Profile>;
}

/** One of the user's active memberships, with the venues it covers. */
export interface MyMembership {
  readonly orgId: OrgId;
  readonly orgName: string;
  /** A suspended organization's members can't use it (ADR-0041). */
  readonly orgStatus: RecordStatus;
  readonly role: Role;
  /** Ordered by slug. */
  readonly venues: readonly { venueId: VenueId; name: LocalizedText }[];
}

/** The user's own memberships; RLS limits them to that user (ADR-0032). */
export interface MembershipRepository {
  /** Active memberships, ordered by organization name. */
  listMine(): Promise<MyMembership[]>;
}

/** What a use case gets inside one user transaction. */
export interface UserTransactionContext {
  readonly userId: UserId;
  readonly profiles: ProfileRepository;
  readonly memberships: MembershipRepository;
  /** Whether the user is a platform admin (ADR-0039). */
  isPlatformAdmin(): Promise<boolean>;
}

/**
 * Runs a use case's work in one transaction scoped to a user (ADR-0030): only
 * rows owned by `userId` in user-scoped tables are visible.
 */
export interface UserUnitOfWork {
  run<T>(
    userId: UserId,
    fn: (ctx: UserTransactionContext) => Promise<T>,
  ): Promise<T>;
}
