import { LOCAL_SUPABASE_URL } from "@/infra/auth/env";
import { seedDemoStaff } from "@/infra/auth/demo-staff";
import { createDb } from "@/infra/db/client";
import { seedDemo, seedDemoMemberships } from "@/infra/db/demo-tenant";
import { LOCAL_DATABASE_URL } from "@/infra/db/env";

// `pnpm e2e` runs against the local Supabase stack (F-AUTH-LOGIN): Auth for
// sign-in, Postgres for profiles, Mailpit for email links. The stack has to
// be up and migrated; the demo tenant, its two staff users and their
// memberships are created or reset here (F-AUTH-RBAC).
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
  } finally {
    await pool.end();
  }
}
