// Test-only: an in-memory platform unit of work for the operator use cases,
// with a fake clock, transactions that roll back on a throw, and the
// operator check and the audit rule of the real one (ADR-0035, ADR-0039).
import { vi } from "vitest";

import { parseUserId, type UserId } from "@/core/auth/identity";
import type {
  PlatformAuditActor,
  PlatformAuditRecord,
} from "@/core/audit/audit-entry";
import type { DomainEvent } from "@/core/events/domain-event";
import {
  parseInvitationId,
  type Invitation,
} from "@/core/invitations/invitation";
import {
  parseOrgId,
  parseVenueId,
  type OrgId,
  type VenueId,
} from "@/core/tenancy/ids";
import type { RetentionDays } from "@/core/tenancy/retention";
import { DEFAULT_VENUE_SETTINGS, type Venue } from "@/core/tenancy/venue";

import { UnauditedPlatformWorkError } from "../audit/audited-platform-work";
import type { InvitationScope } from "../ports/invitation-scope";
import type {
  PlatformOrganization,
  PlatformTransactionContext,
  PlatformUnitOfWork,
} from "../ports/platform-unit-of-work";
import { NotAPlatformAdminError, VenueSlugTakenError } from "./errors";

export const operatorId = parseUserId("0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a");
export const memberId = parseUserId("0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b");
export const DAY_MS = 24 * 60 * 60 * 1000;

const uuid = (prefix: string, n: number) =>
  `${prefix}-0000-4000-8000-${String(n).padStart(12, "0")}`;

interface State {
  organizations: PlatformOrganization[];
  venues: Venue[];
  invitations: Invitation[];
  /** Active members per organization. */
  members: Map<OrgId, UserId[]>;
  audit: { actor: PlatformAuditActor; record: PlatformAuditRecord }[];
  events: DomainEvent[];
}

export interface FakePlatform {
  readonly platform: PlatformUnitOfWork;
  readonly state: State;
  /** The transaction time; move it to test expiry. */
  now: Date;
  /** Adds an organization with one venue, as if created earlier. */
  addOrganization(name?: string): { orgId: OrgId; venueId: VenueId };
}

export function fakePlatform(): FakePlatform {
  let ids = 0;
  const next = () => (ids += 1);
  const state: State = {
    organizations: [],
    venues: [],
    invitations: [],
    members: new Map(),
    audit: [],
    events: [],
  };
  const fake = {
    state,
    now: new Date("2026-12-10T10:00:00Z"),
  } as FakePlatform & { now: Date };

  const venue = (
    orgId: OrgId,
    input: Omit<Venue, "id" | "orgId" | "status" | "settings"> & {
      timezone: string;
      defaultLocale: Venue["settings"]["defaultLocale"];
    },
  ): Venue => ({
    id: parseVenueId(uuid("bbbbbbbb", next())),
    orgId,
    slug: input.slug,
    name: input.name,
    status: "active",
    settings: {
      ...DEFAULT_VENUE_SETTINGS,
      timezone: input.timezone,
      defaultLocale: input.defaultLocale,
    },
  });

  fake.addOrganization = (name = "Existing Org") => {
    const orgId = parseOrgId(uuid("aaaaaaaa", next()));
    state.organizations.push({
      id: orgId,
      name,
      status: "active",
      retentionDays: 30 as RetentionDays,
      createdAt: fake.now,
    });
    const created = venue(orgId, {
      slug: `existing-${ids}`,
      name: { pl: "Lokal" },
      timezone: "Europe/Warsaw",
      defaultLocale: "pl",
    });
    state.venues.push(created);
    state.members.set(orgId, [memberId]);
    return { orgId, venueId: created.id };
  };

  const patch = <T extends { id: string }>(
    rows: T[],
    id: string,
    changes: Partial<T>,
  ) => {
    const index = rows.findIndex((row) => row.id === id);
    rows[index] = { ...rows[index]!, ...changes };
    return rows[index]!;
  };

  function scope(
    orgId: OrgId,
    audit: PlatformTransactionContext["audit"],
    outbox: PlatformTransactionContext["outbox"],
  ): InvitationScope {
    const mine = () => state.invitations.filter((row) => row.orgId === orgId);
    const expiry = () => new Date(fake.now.getTime() + 7 * DAY_MS);
    return {
      organization: {
        get: () =>
          Promise.resolve(
            state.organizations.find((org) => org.id === orgId) ?? null,
          ),
      },
      venues: {
        list: () =>
          Promise.resolve(state.venues.filter((v) => v.orgId === orgId)),
        get: (id) =>
          Promise.resolve(
            state.venues.find((v) => v.orgId === orgId && v.id === id) ?? null,
          ),
      },
      invitations: {
        now: () => Promise.resolve(fake.now),
        lockOpenInvitations: () => Promise.resolve(),
        countOpen: () =>
          Promise.resolve(
            mine().filter(
              (row) => row.status === "pending" && row.expiresAt > fake.now,
            ).length,
          ),
        findPendingByEmail: (email) =>
          Promise.resolve(
            mine().find(
              (row) => row.email === email && row.status === "pending",
            ) ?? null,
          ),
        listPending: () =>
          Promise.resolve(mine().filter((row) => row.status === "pending")),
        get: (id) =>
          Promise.resolve(mine().find((row) => row.id === id) ?? null),
        findByTokenHash: () => Promise.resolve(null),
        create: ({ terms, invitedBy }) => {
          const row: Invitation = {
            id: parseInvitationId(uuid("cccccccc", next())),
            orgId,
            ...terms,
            status: "pending",
            expiresAt: expiry(),
            createdAt: fake.now,
            invitedBy,
          };
          state.invitations.push(row);
          return Promise.resolve(row);
        },
        rotateToken: (id) =>
          Promise.resolve(
            patch(state.invitations, id, { expiresAt: expiry() }),
          ),
        markRevoked: (id) => {
          patch(state.invitations, id, { status: "revoked" });
          return Promise.resolve();
        },
        markAccepted: () => Promise.reject(new Error("not in the console")),
      },
      memberships: { findByUser: () => Promise.resolve(null) },
      outbox,
      audit: { record: (record) => audit.record({ ...record, orgId }) },
    };
  }

  function context(
    actor: PlatformAuditActor,
    onRecord: () => void,
  ): PlatformTransactionContext {
    const audit: PlatformTransactionContext["audit"] = {
      record: (record) => {
        state.audit.push({ actor, record });
        onRecord();
        return Promise.resolve();
      },
    };
    const outbox: PlatformTransactionContext["outbox"] = {
      append: (event) => {
        state.events.push(event);
        return Promise.resolve();
      },
    };
    return {
      audit,
      outbox,
      organizations: {
        list: () =>
          Promise.resolve(
            [...state.organizations]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((org) => ({
                id: org.id,
                name: org.name,
                status: org.status,
                createdAt: org.createdAt,
                venueCount: state.venues.filter((v) => v.orgId === org.id)
                  .length,
                memberCount: state.members.get(org.id)?.length ?? 0,
              })),
          ),
        get: (orgId) =>
          Promise.resolve(
            state.organizations.find((org) => org.id === orgId) ?? null,
          ),
        memberCount: (orgId) =>
          Promise.resolve(state.members.get(orgId)?.length ?? 0),
        create: (name) => {
          const orgId = parseOrgId(uuid("aaaaaaaa", next()));
          state.organizations.push({
            id: orgId,
            name,
            status: "active",
            retentionDays: 30 as RetentionDays,
            createdAt: fake.now,
          });
          return Promise.resolve(orgId);
        },
        setStatus: (orgId, status) => {
          patch(state.organizations, orgId, { status });
          return Promise.resolve();
        },
        setRetentionDays: (orgId, retentionDays) => {
          patch(state.organizations, orgId, { retentionDays });
          return Promise.resolve();
        },
      },
      venues: {
        list: (orgId) =>
          Promise.resolve(
            state.venues
              .filter((v) => v.orgId === orgId)
              .sort((a, b) => a.slug.localeCompare(b.slug)),
          ),
        get: (orgId, venueId) =>
          Promise.resolve(
            state.venues.find((v) => v.orgId === orgId && v.id === venueId) ??
              null,
          ),
        slugTaken: (slug) =>
          Promise.resolve(state.venues.some((v) => v.slug === slug)),
        create: (input) => {
          if (state.venues.some((v) => v.slug === input.slug)) {
            return Promise.reject(new VenueSlugTakenError());
          }
          const created = venue(input.orgId, input);
          state.venues.push(created);
          return Promise.resolve(created.id);
        },
        setStatus: (_orgId, venueId, status) => {
          patch(state.venues, venueId, { status });
          return Promise.resolve();
        },
      },
      scope: (orgId) => scope(orgId, audit, outbox),
    };
  }

  const platform: PlatformUnitOfWork = {
    run: vi.fn(async (actor, fn) => {
      if (actor.kind === "operator" && actor.userId !== operatorId) {
        throw new NotAPlatformAdminError();
      }
      const snapshot = structuredClone({
        organizations: state.organizations,
        venues: state.venues.map((v) => ({
          ...v,
          settings: { ...v.settings },
        })),
        invitations: state.invitations,
        audit: state.audit,
        events: state.events,
      });
      let recorded = 0;
      try {
        const result = await fn(context(actor, () => (recorded += 1)));
        if (recorded === 0) throw new UnauditedPlatformWorkError();
        return result;
      } catch (error) {
        state.organizations = snapshot.organizations;
        state.venues = snapshot.venues;
        state.invitations = snapshot.invitations;
        state.audit = snapshot.audit;
        state.events = snapshot.events;
        throw error;
      }
    }) as PlatformUnitOfWork["run"],
  };
  (fake as { platform: PlatformUnitOfWork }).platform = platform;
  return fake;
}
