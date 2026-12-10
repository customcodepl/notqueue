import {
  DEMO_STAFF_EMAIL,
  DEMO_STAFF_PASSWORD,
  DEMO_VENUE_STAFF_EMAIL,
  seedDemoStaff,
} from "@/infra/auth/demo-staff";

import { createDb, isLocalDatabaseUrl } from "./client";
import { seedDemo, seedDemoMemberships } from "./demo-tenant";
import { readDatabaseUrl } from "./env";

// `pnpm db:seed`: the demo tenant and its two staff accounts on the local
// stack only (F-TENANT-CORE decision 6, F-AUTH-RBAC). Hosted projects get
// tenants through the operator console.

if (import.meta.url === `file://${process.argv[1]}`) {
  const url = readDatabaseUrl("MIGRATIONS_DATABASE_URL", process.env, {
    localFallback: true,
  });
  if (!isLocalDatabaseUrl(url)) {
    console.error("db:seed runs only against the local stack.");
    process.exit(1);
  }
  const { db, pool } = createDb(url, 1);
  seedDemo(db)
    .then(seedDemoStaff)
    .then((staff) => seedDemoMemberships(db, staff))
    .then(() =>
      console.log(
        [
          "Demo tenant seeded. Sign in with either account:",
          `  ${DEMO_STAFF_EMAIL} / ${DEMO_STAFF_PASSWORD} (admin)`,
          `  ${DEMO_VENUE_STAFF_EMAIL} / ${DEMO_STAFF_PASSWORD} (staff, demo venue only)`,
        ].join("\n"),
      ),
    )
    .catch((error: unknown) => {
      // Only the message: errors from pg can include connection details.
      console.error(
        `Seeding failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
