import type { PlatformUnitOfWork } from "@/application/ports/platform-unit-of-work";
import { NotAMemberError } from "@/application/authz/errors";
import type { TenantUnitOfWork } from "@/application/ports/tenant-unit-of-work";
import type { UserUnitOfWork } from "@/application/ports/user-unit-of-work";

import type { Db } from "./client";
import { findActor } from "./memberships";
import { drizzleEventOutbox } from "./outbox";
import { withPlatformTransaction } from "./platform-transaction";
import { drizzleProfileRepository } from "./profiles";
import { withTenantTransaction } from "./tenant-transaction";
import { withUserTransaction } from "./user-transaction";

// All take a getter, so the database is touched only on first use.

export function drizzleTenantUnitOfWork(getDb: () => Db): TenantUnitOfWork {
  return {
    run: (orgId, fn) =>
      withTenantTransaction(getDb(), orgId, (tx) =>
        fn({ orgId, outbox: drizzleEventOutbox(tx) }),
      ),
    // The membership is read in the same transaction as the work, so a
    // disabled member is refused on their next request (ADR-0029, ADR-0032).
    runAs: (userId, orgId, fn) =>
      withTenantTransaction(
        getDb(),
        orgId,
        async (tx) => {
          const actor = await findActor(tx, userId, orgId);
          if (!actor) throw new NotAMemberError();
          return fn({ orgId, outbox: drizzleEventOutbox(tx), actor });
        },
        { userId },
      ),
  };
}

export function drizzlePlatformUnitOfWork(getDb: () => Db): PlatformUnitOfWork {
  return {
    run: (fn) =>
      withPlatformTransaction(getDb(), (tx) =>
        fn({ outbox: drizzleEventOutbox(tx) }),
      ),
  };
}

export function drizzleUserUnitOfWork(getDb: () => Db): UserUnitOfWork {
  return {
    run: (userId, fn) =>
      withUserTransaction(getDb(), userId, (tx) =>
        fn({ userId, profiles: drizzleProfileRepository(tx, userId) }),
      ),
  };
}
