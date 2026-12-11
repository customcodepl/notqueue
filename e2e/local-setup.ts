import { LOCAL_SUPABASE_URL } from "@/infra/auth/env";
import { seedDemoStaff } from "@/infra/auth/demo-staff";
import { createDb } from "@/infra/db/client";
import {
  seedDemo,
  seedDemoMemberships,
  seedDemoOperator,
} from "@/infra/db/demo-tenant";
import { LOCAL_DATABASE_URL } from "@/infra/db/env";

// `pnpm e2e` runs against the local Supabase stack (F-AUTH-LOGIN): Auth for
// sign-in, Postgres for profiles, Mailpit for email links. The stack has to
// be up and migrated; the demo tenant, its two staff users and their
// memberships (F-AUTH-RBAC) and the demo operator (F-PLATFORM-CONSOLE) are
// created or reset here.
export default async function localSetup() {
  const health = await fetch(`${LOCAL_SUPABASE_URL}/auth/v1/health`).catch(
    () => null,
  );
  if (!health?.ok) {
    throw new Error(
      "The local Supabase stack is not running: pnpm db:start && pnpm db:migrate",
    );
  }
  const staff = await seedDemoStaff();
  // As the owner, like `pnpm db:seed`.
  const { db, pool } = createDb(LOCAL_DATABASE_URL, 1);
  try {
    await seedDemo(db);
    await seedDemoMemberships(db, staff);
    await seedDemoOperator(db, staff.operatorUserId);
  } finally {
    await pool.end();
  }
}
