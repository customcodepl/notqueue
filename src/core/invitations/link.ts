import { isUuid, type OrgId } from "../tenancy/ids";

// The parts of an invitation token the browser needs: no Node APIs here, so
// the invite page doesn't ship a crypto polyfill (F-DESIGN-SYSTEM, ADR-0043).
// Hashing and encoding stay in ./token.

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
