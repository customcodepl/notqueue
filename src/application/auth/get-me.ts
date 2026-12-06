import type { AuthIdentity, Profile } from "@/core/auth/identity";

import type { UserUnitOfWork } from "../ports/user-unit-of-work";

export interface Me {
  readonly identity: AuthIdentity;
  readonly profile: Profile;
}

export type GetMe = (identity: AuthIdentity) => Promise<Me>;

/**
 * The signed-in user with their profile. A user who signed in before the
 * profile existed (e.g. through a Bearer token) gets it created here.
 */
export function getMe(deps: { users: UserUnitOfWork }): GetMe {
  return async (identity) => {
    const profile = await deps.users.run(identity.userId, (ctx) =>
      ctx.profiles.ensure(),
    );
    return { identity, profile };
  };
}
