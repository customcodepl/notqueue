import { ensureConfirmedUser } from "./admin";
import { LOCAL_SECRET_KEY, LOCAL_SUPABASE_URL } from "./env";

// The local staff account (F-AUTH-LOGIN): local stack only, a fixed
// development password. Created by `pnpm db:seed` and the E2E setup.

export const DEMO_STAFF_EMAIL = "staff@demo.local";
export const DEMO_STAFF_PASSWORD = "notqueue-demo-1";

/** Creates the demo staff user on the local stack, or resets its password. */
export async function seedDemoStaff(): Promise<void> {
  await ensureConfirmedUser(
    { url: LOCAL_SUPABASE_URL, secretKey: LOCAL_SECRET_KEY },
    DEMO_STAFF_EMAIL,
    DEMO_STAFF_PASSWORD,
  );
}
