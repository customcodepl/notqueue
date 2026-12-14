import { and, asc, eq, gt, sql } from "drizzle-orm";

import { InvitationPendingError } from "@/application/invitations/errors";
import type { InvitationRepository } from "@/application/ports/tenant-unit-of-work";
import { parseUserId } from "@/core/auth/identity";
import { isRole } from "@/core/authz/role";
import { ALL_VENUES, selectedVenues } from "@/core/authz/venue-scope";
import { isLocale } from "@/core/i18n/locale";
import {
  parseInvitationId,
  type Invitation,
} from "@/core/invitations/invitation";
import { parseOrgId, parseVenueId, type OrgId } from "@/core/tenancy/ids";

import { pgErrorCode } from "./pg-errors";
import { invitations, invitationVenues } from "./schema";
import type { Tx } from "./transaction";

type Row = typeof invitations.$inferSelect;

const UNIQUE_VIOLATION = "23505";

/**
 * The tenant transaction's invitations (ADR-0036). RLS limits every query
 * to `orgId`; the explicit filters keep queries correct on their own.
 */
export function drizzleInvitationRepository(
  tx: Tx,
  orgId: OrgId,
): InvitationRepository {
  async function toInvitations(rows: Row[]): Promise<Invitation[]> {
    if (rows.length === 0) return [];
    const venueRows = await tx
      .select({
        invitationId: invitationVenues.invitationId,
        venueId: invitationVenues.venueId,
      })
      .from(invitationVenues)
      .where(eq(invitationVenues.orgId, orgId));
    return rows.map((row) => {
      if (!isRole(row.role)) throw new Error("Unknown invitation role");
      if (!isLocale(row.locale)) throw new Error("Unknown invitation locale");
      return {
        id: parseInvitationId(row.id),
        orgId: parseOrgId(row.orgId),
        email: row.email,
        role: row.role,
        venueScope:
          row.venueScope === "all"
            ? ALL_VENUES
            : selectedVenues(
                venueRows
                  .filter((venue) => venue.invitationId === row.id)
                  .map((venue) => parseVenueId(venue.venueId)),
              ),
        locale: row.locale,
        status: row.status,
        expiresAt: row.expiresAt,
        createdAt: row.createdAt,
        invitedBy: row.invitedBy === null ? null : parseUserId(row.invitedBy),
      };
    });
  }

  async function one(rows: Row[]): Promise<Invitation | null> {
    const [invitation] = await toInvitations(rows);
    return invitation ?? null;
  }

  function selectWhere(
    condition: ReturnType<typeof eq>,
    lock: boolean | undefined,
  ) {
    const query = tx
      .select()
      .from(invitations)
      .where(and(eq(invitations.orgId, orgId), condition));
    return lock ? query.for("update") : query;
  }

  return {
    async now() {
      const { rows } = await tx.execute<{ now: Date }>(
        sql`select now() as now`,
      );
      return new Date(rows[0]!.now);
    },

    // A transaction-level advisory lock: no table privilege needed, released
    // at commit or rollback. The key is the organization's, in a namespace
    // of its own.
    async lockOpenInvitations() {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`invitations:${orgId}`}, 0))`,
      );
    },

    async countOpen() {
      const [row] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(invitations)
        .where(
          and(
            eq(invitations.orgId, orgId),
            eq(invitations.status, "pending"),
            gt(invitations.expiresAt, sql`now()`),
          ),
        );
      return row!.count;
    },

    findPendingByEmail: async (email) =>
      one(
        await tx
          .select()
          .from(invitations)
          .where(
            and(
              eq(invitations.orgId, orgId),
              eq(invitations.email, email),
              eq(invitations.status, "pending"),
            ),
          ),
      ),

    listPending: async () =>
      toInvitations(
        await tx
          .select()
          .from(invitations)
          .where(
            and(
              eq(invitations.orgId, orgId),
              eq(invitations.status, "pending"),
            ),
          )
          .orderBy(asc(invitations.createdAt), asc(invitations.id)),
      ),

    get: async (id, options = {}) =>
      one(await selectWhere(eq(invitations.id, id), options.lock)),

    findByTokenHash: async (tokenHash, options = {}) =>
      one(
        await selectWhere(eq(invitations.tokenHash, tokenHash), options.lock),
      ),

    async create({ terms, tokenHash, invitedBy }) {
      let row: Row | undefined;
      try {
        [row] = await tx
          .insert(invitations)
          .values({
            orgId,
            email: terms.email,
            role: terms.role,
            venueScope: terms.venueScope.kind,
            locale: terms.locale,
            tokenHash,
            invitedBy,
          })
          .returning();
      } catch (error) {
        // invitations_pending_email_idx: a pending invitation for the
        // address exists (a caller that skipped lockOpenInvitations). The
        // transaction is aborted either way.
        if (pgErrorCode(error) === UNIQUE_VIOLATION) {
          throw new InvitationPendingError();
        }
        throw error;
      }
      if (terms.venueScope.kind === "selected") {
        await tx.insert(invitationVenues).values(
          [...terms.venueScope.venueIds].map((venueId) => ({
            orgId,
            invitationId: row!.id,
            venueId,
          })),
        );
      }
      return (await one([row!]))!;
    },

    async rotateToken(id, tokenHash) {
      const rows = await tx
        .update(invitations)
        .set({ tokenHash, expiresAt: sql`now() + interval '7 days'` })
        .where(and(eq(invitations.orgId, orgId), eq(invitations.id, id)))
        .returning();
      const invitation = await one(rows);
      if (!invitation) throw new Error("Invitation to rotate not found");
      return invitation;
    },

    async markRevoked(id) {
      await tx
        .update(invitations)
        .set({ status: "revoked", revokedAt: sql`now()` })
        .where(and(eq(invitations.orgId, orgId), eq(invitations.id, id)));
    },

    async markAccepted(id, { userId, membershipId }) {
      await tx
        .update(invitations)
        .set({
          status: "accepted",
          acceptedAt: sql`now()`,
          acceptedBy: userId,
          membershipId,
        })
        .where(and(eq(invitations.orgId, orgId), eq(invitations.id, id)));
    },
  };
}
