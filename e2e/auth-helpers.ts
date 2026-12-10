import {
  DEMO_STAFF_EMAIL,
  DEMO_STAFF_PASSWORD,
  DEMO_VENUE_STAFF_EMAIL,
} from "@/infra/auth/demo-staff";
import { DEMO_ORG_ID } from "@/infra/db/demo-tenant";

/**
 * The staff account E2E signs in with: the seeded demo user locally, the
 * dedicated staging user on previews (F-AUTH-LOGIN decision 8), whose
 * credentials come from the GitHub environment.
 */
export function staffCredentials(): { email: string; password: string } {
  if (!process.env.PLAYWRIGHT_BASE_URL) {
    return { email: DEMO_STAFF_EMAIL, password: DEMO_STAFF_PASSWORD };
  }
  const email = process.env.E2E_STAFF_EMAIL;
  const password = process.env.E2E_STAFF_PASSWORD;
  if (!email || !password) {
    throw new Error("Set E2E_STAFF_EMAIL and E2E_STAFF_PASSWORD.");
  }
  return { email, password };
}

/** The local demo staff member scoped to one venue (F-AUTH-RBAC); local only. */
export function venueStaffCredentials(): { email: string; password: string } {
  return { email: DEMO_VENUE_STAFF_EMAIL, password: DEMO_STAFF_PASSWORD };
}

/**
 * The organization the account from `staffCredentials()` administers: the
 * seeded demo tenant locally; on previews the "E2E Org" that the product
 * owner created once on staging (F-AUTH-RBAC decision 8).
 */
export function staffOrganization(): {
  id: string;
  name: string;
  venues: string[];
} {
  return process.env.PLAYWRIGHT_BASE_URL
    ? {
        id: "00000000-0000-4000-8000-0000000e2e01",
        name: "E2E Org",
        venues: ["Lokal E2E"],
      }
    : {
        id: DEMO_ORG_ID,
        name: "Demo Bistro sp. z o.o.",
        venues: ["Demo Bistro", "Demo Bistro Ogród"],
      };
}
