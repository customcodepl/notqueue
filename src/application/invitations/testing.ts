// Test-only: an in-memory tenant unit of work for the invitation use cases,
// with one organization, its venues and a fake clock.
import { vi } from "vitest";

import { parseUserId, type UserId } from "@/core/auth/identity";
import type { Actor } from "@/core/authz/authorize";
import type { AuditRecord } from "@/core/audit/audit-entry";
import type { DomainEvent } from "@/core/events/domain-event";
import {
  parseInvitationId,
  type Invitation,
} from "@/core/invitations/invitation";
import { parseOrgId, parseVenueId } from "@/core/tenancy/ids";
import {
  DEFAULT_VENUE_SETTINGS,
  type RecordStatus,
  type Venue,
} from "@/core/tenancy/venue";

import { NotAMemberError } from "../authz/errors";
import type {
  ActorTransactionContext,
  InvitationRepository,
  MembershipWriter,
  TenantTransactionContext,
  TenantUnitOfWork,
} from "../ports/tenant-unit-of-work";

export const orgId = parseOrgId("00000000-0000-4000-8000-00000000000a");
export const venueId = parseVenueId("00000000-0000-4000-8000-0000000000a1");
export const otherOrgVenueId = parseVenueId(
  "00000000-0000-4000-8000-0000000000b1",
);
export const adminId = parseUserId("11111111-1111-4111-8111-111111111111");
export const staffId = parseUserId("22222222-2222-4222-8222-222222222222");
export const DAY_MS = 24 * 60 * 60 * 1000;

const venue: Venue = {
  id: venueId,
  orgId,
  slug: "bistro",
  name: { pl: "Bistro" },
  status: "active",
  settings: { ...DEFAULT_VENUE_SETTINGS, timezone: "Europe/Warsaw" },
};

interface StoredInvitation extends Invitation {
  tokenHash: string;
  acceptedBy?: UserId;
  membershipId?: string;
}

/** The state of the fake, for assertions. */
export interface FakeTenants {
  readonly tenants: TenantUnitOfWork;
  readonly invitations: StoredInvitation[];
  readonly members: Map<UserId, { id: string; role: string; scope: string }>;
  readonly audit: { actor: UserId; record: AuditRecord }[];
  readonly events: DomainEvent[];
  /** The transaction time; move it to test expiry. */
  now: Date;
  /** The organization's status; suspend it to test ADR-0041. */
  orgStatus: RecordStatus;
  /** How many times the invitation lock was taken. */
  locks: number;
  /** Pending-address or cap checks made without the lock held. */
  unlockedChecks: number;
}

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

export function fakeTenants(): FakeTenants {
  let ids = 0;
  const state: FakeTenants = {
    tenants: undefined as unknown as TenantUnitOfWork,
    invitations: [],
    members: new Map([
      [adminId, { id: "m-admin", role: "admin", scope: "all" }],
    ]),
    audit: [],
    events: [],
    now: new Date("2026-12-10T10:00:00Z"),
    orgStatus: "active",
    locks: 0,
    unlockedChecks: 0,
  };
  // Whether the current fake transaction holds the invitation lock.
  let locked = false;
  const checked = () => {
    if (!locked) state.unlockedChecks += 1;
  };
  const expiry = () => new Date(state.now.getTime() + 7 * DAY_MS);
  const find = (predicate: (row: StoredInvitation) => boolean) =>
    state.invitations.find(predicate) ?? null;
  const patch = (id: string, changes: Partial<StoredInvitation>) => {
    const index = state.invitations.findIndex((row) => row.id === id);
    const updated = { ...state.invitations[index]!, ...changes };
    state.invitations[index] = updated;
    return updated;
  };

  const invitations: InvitationRepository = {
    now: () => Promise.resolve(state.now),
    lockOpenInvitations: () => {
      state.locks += 1;
      locked = true;
      return Promise.resolve();
    },
    countOpen: () => {
      checked();
      return Promise.resolve(
        state.invitations.filter(
          (row) => row.status === "pending" && row.expiresAt > state.now,
        ).length,
      );
    },
    findPendingByEmail: (email) => {
      checked();
      return Promise.resolve(
        find((row) => row.email === email && row.status === "pending"),
      );
    },
    listPending: () =>
      Promise.resolve(
        state.invitations.filter((row) => row.status === "pending"),
      ),
    get: (id) => Promise.resolve(find((row) => row.id === id)),
    findByTokenHash: (hash) =>
      Promise.resolve(find((row) => row.tokenHash === hex(hash))),
    create: ({ terms, tokenHash, invitedBy }) => {
      ids += 1;
      const row: StoredInvitation = {
        id: parseInvitationId(
          `99999999-9999-4999-8999-${String(ids).padStart(12, "0")}`,
        ),
        orgId,
        ...terms,
        status: "pending",
        expiresAt: expiry(),
        createdAt: state.now,
        invitedBy,
        tokenHash: hex(tokenHash),
      };
      state.invitations.push(row);
      return Promise.resolve(row);
    },
    rotateToken: (id, tokenHash) =>
      Promise.resolve(
        patch(id, { tokenHash: hex(tokenHash), expiresAt: expiry() }),
      ),
    markRevoked: (id) => {
      patch(id, { status: "revoked" });
      return Promise.resolve();
    },
    markAccepted: (id, { userId, membershipId }) => {
      patch(id, { status: "accepted", acceptedBy: userId, membershipId });
      return Promise.resolve();
    },
  };

  const memberships: MembershipWriter = {
    findByUser: (userId) => Promise.resolve(state.members.get(userId) ?? null),
    create: ({ userId, role, venueScope }) => {
      const id = `m-${state.members.size + 1}`;
      state.members.set(userId, { id, role, scope: venueScope.kind });
      return Promise.resolve(id);
    },
  };

  function context(): TenantTransactionContext {
    return {
      orgId,
      outbox: {
        append: (event) => {
          state.events.push(event);
          return Promise.resolve();
        },
      },
      organization: {
        get: () =>
          Promise.resolve({
            id: orgId,
            name: "Bistro Org",
            status: state.orgStatus,
          }),
      },
      venues: {
        list: () => Promise.resolve([venue]),
        get: (id) => Promise.resolve(id === venueId ? venue : null),
      },
      invitations,
      memberships,
    };
  }

  const auditAs = (actor: UserId) => ({
    record: (record: AuditRecord) => {
      state.audit.push({ actor, record });
      return Promise.resolve();
    },
  });

  // Each "transaction" works on a copy and commits only if `fn` succeeds.
  async function transaction<T>(fn: () => Promise<T>): Promise<T> {
    const snapshot = {
      invitations: [...state.invitations],
      members: new Map(state.members),
      audit: [...state.audit],
      events: [...state.events],
    };
    locked = false;
    try {
      return await fn();
    } catch (error) {
      state.invitations.splice(0, Infinity, ...snapshot.invitations);
      state.members.clear();
      for (const [k, v] of snapshot.members) state.members.set(k, v);
      state.audit.splice(0, Infinity, ...snapshot.audit);
      state.events.splice(0, Infinity, ...snapshot.events);
      throw error;
    }
  }

  const tenants: TenantUnitOfWork = {
    run: vi.fn((id, fn) =>
      transaction(() =>
        id === orgId
          ? fn(context())
          : fn({ ...context(), invitations: emptyRepo(invitations) }),
      ),
    ) as TenantUnitOfWork["run"],
    runAs: vi.fn((userId, id, fn) =>
      transaction(async () => {
        const member = state.members.get(userId);
        if (id !== orgId || !member) throw new NotAMemberError();
        const actor: Actor = {
          userId,
          orgId,
          role: member.role === "admin" ? "admin" : "staff",
          venueScope:
            member.role === "admin"
              ? { kind: "all" }
              : { kind: "selected", venueIds: new Set([venueId]) },
        };
        const ctx: ActorTransactionContext = {
          ...context(),
          actor,
          audit: auditAs(userId),
        };
        return fn(ctx);
      }),
    ) as TenantUnitOfWork["runAs"],
    runAsInvitee: vi.fn((userId, _id, fn) =>
      transaction(() => fn({ ...context(), userId, audit: auditAs(userId) })),
    ) as TenantUnitOfWork["runAsInvitee"],
  };
  (state as { tenants: TenantUnitOfWork }).tenants = tenants;
  return state;
}

/** Another organization sees none of these invitations (RLS). */
function emptyRepo(repo: InvitationRepository): InvitationRepository {
  return {
    ...repo,
    findByTokenHash: () => Promise.resolve(null),
    get: () => Promise.resolve(null),
  };
}
