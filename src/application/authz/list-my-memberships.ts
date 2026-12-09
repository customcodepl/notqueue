import type { UserId } from "@/core/auth/identity";

import type { MyMembership, UserUnitOfWork } from "../ports/user-unit-of-work";

export type ListMyMemberships = (userId: UserId) => Promise<MyMembership[]>;

/**
 * The signed-in user's active memberships across organizations, with the
 * venues each covers (ADR-0032). Read in one user transaction: RLS shows only
 * what the user's own memberships cover.
 */
export function listMyMemberships(deps: {
  users: UserUnitOfWork;
}): ListMyMemberships {
  return (userId) =>
    deps.users.run(userId, (ctx) => ctx.memberships.listMine());
}
