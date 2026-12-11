import type { UserId } from "@/core/auth/identity";

import { ensureConfirmedUser } from "./admin-fixtures";
import { LOCAL_SECRET_KEY, LOCAL_SUPABASE_URL } from "./env";

// The local staff accounts: local stack only, a fixed development password.
// Created by `pnpm db:seed` and the E2E setup. `staff@demo.local` is the
// demo organization's admin (F-AUTH-LOGIN, F-AUTH-RBAC);
// `venue-staff@demo.local` is staff scoped to the demo venue (F-AUTH-RBAC);
// `operator@demo.local` is a platform admin, a member of no organization
// (F-PLATFORM-CONSOLE).

export const DEMO_STAFF_EMAIL = "staff@demo.local";
export const DEMO_VENUE_STAFF_EMAIL = "venue-staff@demo.local";
export const DEMO_OPERATOR_EMAIL = "operator@demo.local";
export const DEMO_STAFF_PASSWORD = "notqueue-demo-1";

export interface DemoStaff {
  readonly adminUserId: UserId;
  readonly venueStaffUserId: UserId;
  readonly operatorUserId: UserId;
}

/** Creates the three demo users on the local stack, or resets their passwords. */
export async function seedDemoStaff(): Promise<DemoStaff> {
  const config = { url: LOCAL_SUPABASE_URL, secretKey: LOCAL_SECRET_KEY };
  return {
    adminUserId: await ensureConfirmedUser(
      config,
      DEMO_STAFF_EMAIL,
      DEMO_STAFF_PASSWORD,
    ),
    venueStaffUserId: await ensureConfirmedUser(
      config,
      DEMO_VENUE_STAFF_EMAIL,
      DEMO_STAFF_PASSWORD,
    ),
    operatorUserId: await ensureConfirmedUser(
      config,
      DEMO_OPERATOR_EMAIL,
      DEMO_STAFF_PASSWORD,
    ),
  };
}
