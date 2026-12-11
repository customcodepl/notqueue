import type { UserId } from "@/core/auth/identity";

import type { UserUnitOfWork } from "../ports/user-unit-of-work";

export type IsOperator = (userId: UserId) => Promise<boolean>;

/**
 * Whether the user is a platform admin (ADR-0039), read in their own user
 * transaction. The API asks before an operator route validates its request,
 * so a non-operator learns nothing about the console; the platform unit of
 * work checks again in every transaction.
 */
export function isOperator(deps: { users: UserUnitOfWork }): IsOperator {
  return (userId) => deps.users.run(userId, (ctx) => ctx.isPlatformAdmin());
}
