import { DEMO_STAFF_EMAIL, DEMO_STAFF_PASSWORD } from "@/infra/auth/demo-staff";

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
