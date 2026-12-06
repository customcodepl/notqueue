import { eq } from "drizzle-orm";

import type { ProfileRepository } from "@/application/ports/user-unit-of-work";
import type { Profile, UserId } from "@/core/auth/identity";
import { isLocale } from "@/core/i18n/locale";

import { profiles } from "./schema";
import type { Tx } from "./transaction";

type ProfileRow = typeof profiles.$inferSelect;

export function toProfile(row: ProfileRow): Profile {
  return {
    userId: row.userId as UserId,
    displayName: row.displayName,
    // A locale removed from the supported list reads as "not chosen".
    locale: isLocale(row.locale) ? row.locale : null,
  };
}

/** Profiles of the transaction's user; RLS hides everyone else's (ADR-0030). */
export function drizzleProfileRepository(
  tx: Tx,
  userId: UserId,
): ProfileRepository {
  const get = async () => {
    const [row] = await tx
      .select()
      .from(profiles)
      .where(eq(profiles.userId, userId));
    return row ? toProfile(row) : null;
  };
  return {
    get,
    ensure: async () => {
      await tx.insert(profiles).values({ userId }).onConflictDoNothing();
      const profile = await get();
      if (!profile) throw new Error("Profile not visible after insert");
      return profile;
    },
  };
}
