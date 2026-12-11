import type { AuthIdentity, Profile } from "@/core/auth/identity";

import type { UserUnitOfWork } from "../ports/user-unit-of-work";

export interface Me {
  readonly identity: AuthIdentity;
  readonly profile: Profile;
  /** Whether the user is a platform admin, to link to the console (ADR-0039). */
  readonly isOperator: boolean;
}

export type GetMe = (identity: AuthIdentity) => Promise<Me>;

/**
 * The signed-in user with their profile and whether they are an operator.
 * A user who signed in before the profile existed (e.g. through a Bearer
 * token) gets it created here.
 */
export function getMe(deps: { users: UserUnitOfWork }): GetMe {
  return async (identity) =>
    deps.users.run(identity.userId, async (ctx) => ({
      identity,
      profile: await ctx.profiles.ensure(),
      isOperator: await ctx.isPlatformAdmin(),
    }));
}
