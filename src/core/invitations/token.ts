import { createHash } from "node:crypto";

import type { InvitationToken } from "./link";

export {
  invitationLinkFragment,
  type InvitationToken,
  isInvitationToken,
  parseInvitationLinkFragment,
} from "./link";

/** Random bytes in an invitation token (ADR-0036). */
export const INVITATION_TOKEN_BYTES = 32;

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
