import { LOCAL_SUPABASE_URL } from "@/infra/auth/env";
import { seedDemoStaff } from "@/infra/auth/demo-staff";

// `pnpm e2e` runs against the local Supabase stack (F-AUTH-LOGIN): Auth for
// sign-in, Postgres for profiles, Mailpit for email links. The stack has to
// be up and migrated; the demo staff user is created or reset here.
export default async function localSetup() {
  const health = await fetch(`${LOCAL_SUPABASE_URL}/auth/v1/health`).catch(
    () => null,
  );
  if (!health?.ok) {
    throw new Error(
      "The local Supabase stack is not running: pnpm db:start && pnpm db:migrate",
    );
  }
  await seedDemoStaff();
}
