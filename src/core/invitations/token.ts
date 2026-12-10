import { createHash } from "node:crypto";

import { isUuid, type OrgId } from "../tenancy/ids";

/** Random bytes in an invitation token (ADR-0036). */
export const INVITATION_TOKEN_BYTES = 32;

declare const brand: unique symbol;

/**
 * An invitation token as the invitee holds it: base64url of 32 random bytes.
 * A secret: never log it or put it in a path, a query string or an event.
 */
export type InvitationToken = string & { readonly [brand]: "InvitationToken" };

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export function isInvitationToken(value: unknown): value is InvitationToken {
  return typeof value === "string" && TOKEN.test(value);
}

/** Encodes random bytes from the caller (core never draws randomness itself). */
export function invitationTokenFrom(bytes: Uint8Array): InvitationToken {
  if (bytes.length !== INVITATION_TOKEN_BYTES) {
    throw new RangeError(
      `An invitation token needs ${INVITATION_TOKEN_BYTES} bytes`,
    );
  }
  return Buffer.from(bytes).toString("base64url") as InvitationToken;
}

/** The SHA-256 hash the database stores and lookups compare (ADR-0008). */
export function hashInvitationToken(token: InvitationToken): Uint8Array {
  return new Uint8Array(createHash("sha256").update(token, "utf8").digest());
}

/** The fragment of an invitation link, without the leading `#`: `o=<orgId>&t=<token>`. */
export function invitationLinkFragment(
  orgId: OrgId,
  token: InvitationToken,
): string {
  return new URLSearchParams({ o: orgId, t: token }).toString();
}

/** The organization ID and token from a link's fragment, or null if either is missing or malformed. */
export function parseInvitationLinkFragment(
  fragment: string,
): { orgId: string; token: InvitationToken } | null {
  const params = new URLSearchParams(fragment.replace(/^#/, ""));
  const orgId = params.get("o");
  const token = params.get("t");
  if (!isUuid(orgId) || !isInvitationToken(token)) return null;
  return { orgId: orgId.toLowerCase(), token };
}
