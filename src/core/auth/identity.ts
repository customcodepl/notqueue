import type { Locale } from "../i18n/locale";
import { isUuid } from "../tenancy/ids";

declare const brand: unique symbol;

/** A Supabase Auth user ID (`auth.users.id`) that has been checked to be a UUID. */
export type UserId = string & { readonly [brand]: "UserId" };

export function parseUserId(value: unknown): UserId {
  if (!isUuid(value)) throw new TypeError("UserId must be a UUID");
  return value.toLowerCase() as UserId;
}

/**
 * Who made a request, from a verified access token (ADR-0029). It says nothing
 * about permissions: memberships and roles come from F-AUTH-RBAC.
 */
export interface AuthIdentity {
  readonly userId: UserId;
  /** PII: never log it or put it in a URL, an event or a problem detail. */
  readonly email: string;
  readonly sessionId: string;
}

/** A staff member's own profile, one per user across organizations (ADR-0030). */
export interface Profile {
  readonly userId: UserId;
  readonly displayName: string | null;
  /** The locale the person chose, or null until they choose one. */
  readonly locale: Locale | null;
}
