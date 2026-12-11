import { auditedPlatformWork } from "@/application/audit/audited-platform-work";
import type { PlatformUnitOfWork } from "@/application/ports/platform-unit-of-work";
import {
  NotAMemberError,
  OrganizationSuspendedError,
} from "@/application/authz/errors";
import { requirePlatformAdmin } from "@/application/platform/require-platform-admin";
import type {
  TenantTransactionContext,
  TenantUnitOfWork,
} from "@/application/ports/tenant-unit-of-work";
import type { UserUnitOfWork } from "@/application/ports/user-unit-of-work";
import type { OrgId } from "@/core/tenancy/ids";

import { drizzleMemberAuditLog, drizzlePlatformAuditLog } from "./audit-log";
import type { Db } from "./client";
import { drizzleInvitationRepository } from "./invitations";
import {
  drizzleMembershipRepository,
  drizzleMembershipWriter,
  findActor,
} from "./memberships";
import {
  drizzleOrganizationRepository,
  drizzleVenueRepository,
} from "./organizations";
import { drizzleEventOutbox } from "./outbox";
import { isPlatformAdmin } from "./platform-admins";
import {
  drizzlePlatformOrganizationRepository,
  drizzlePlatformVenueRepository,
  platformInvitationScope,
} from "./platform";
import { withPlatformTransaction } from "./platform-transaction";
import { drizzleProfileRepository } from "./profiles";
import type { Tx } from "./transaction";
import { withTenantTransaction } from "./tenant-transaction";
import { withUserTransaction } from "./user-transaction";

// All take a getter, so the database is touched only on first use.

function tenantContext(tx: Tx, orgId: OrgId): TenantTransactionContext {
  return {
    orgId,
    outbox: drizzleEventOutbox(tx),
    organization: drizzleOrganizationRepository(tx, orgId),
    venues: drizzleVenueRepository(tx, orgId),
    invitations: drizzleInvitationRepository(tx, orgId),
    memberships: drizzleMembershipWriter(tx, orgId),
  };
}

export function drizzleTenantUnitOfWork(getDb: () => Db): TenantUnitOfWork {
  return {
    run: (orgId, fn) =>
      withTenantTransaction(getDb(), orgId, (tx) =>
        fn(tenantContext(tx, orgId)),
      ),
    // The membership is read in the same transaction as the work, so a
    // disabled member is refused on their next request (ADR-0029, ADR-0032),
    // and so is every member of a suspended organization (ADR-0041). A
    // non-member learns nothing, suspended or not.
    runAs: (userId, orgId, fn) =>
      withTenantTransaction(
        getDb(),
        orgId,
        async (tx) => {
          const found = await findActor(tx, userId, orgId);
          if (!found) throw new NotAMemberError();
          if (found.organizationStatus === "suspended") {
            throw new OrganizationSuspendedError();
          }
          const { actor } = found;
          return fn({
            ...tenantContext(tx, orgId),
            actor,
            audit: drizzleMemberAuditLog(tx, orgId, userId),
          });
        },
        { userId },
      ),
    // No membership yet: the invitee becomes a member in `fn` (F-AUTH-INVITES).
    // `app.user_id` is set, so the audit entry's actor passes RLS.
    runAsInvitee: (userId, orgId, fn) =>
      withTenantTransaction(
        getDb(),
        orgId,
        (tx) =>
          fn({
            ...tenantContext(tx, orgId),
            userId,
            audit: drizzleMemberAuditLog(tx, orgId, userId),
          }),
        { userId },
      ),
  };
}

export function drizzlePlatformUnitOfWork(getDb: () => Db): PlatformUnitOfWork {
  return {
    // An operator is checked in the same transaction as the work
    // (ADR-0039), which is attributed and audited (ADR-0035).
    run: (actor, fn) =>
      withPlatformTransaction(getDb(), async (tx) => {
        await requirePlatformAdmin(actor, (userId) =>
          isPlatformAdmin(tx, userId),
        );
        return auditedPlatformWork(
          drizzlePlatformAuditLog(tx, actor),
          (audit) =>
            fn({
              outbox: drizzleEventOutbox(tx),
              audit,
              organizations: drizzlePlatformOrganizationRepository(tx),
              venues: drizzlePlatformVenueRepository(tx),
              scope: (orgId) => platformInvitationScope(tx, orgId, audit),
            }),
        );
      }),
  };
}

export function drizzleUserUnitOfWork(getDb: () => Db): UserUnitOfWork {
  return {
    run: (userId, fn) =>
      withUserTransaction(getDb(), userId, (tx) =>
        fn({
          userId,
          profiles: drizzleProfileRepository(tx, userId),
          memberships: drizzleMembershipRepository(tx),
          isPlatformAdmin: () => isPlatformAdmin(tx, userId),
        }),
      ),
  };
}
