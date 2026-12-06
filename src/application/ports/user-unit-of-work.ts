import type { Profile, UserId } from "@/core/auth/identity";

/** The signed-in user's own profile; RLS limits it to that user (ADR-0030). */
export interface ProfileRepository {
  get(): Promise<Profile | null>;
  /** Creates the profile if it doesn't exist yet and returns it. */
  ensure(): Promise<Profile>;
}

/** What a use case gets inside one user transaction. */
export interface UserTransactionContext {
  readonly userId: UserId;
  readonly profiles: ProfileRepository;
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
