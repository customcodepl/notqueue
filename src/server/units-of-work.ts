import { getDb } from "@/infra/db/client";
import {
  drizzlePlatformUnitOfWork,
  drizzleTenantUnitOfWork,
  drizzleUserUnitOfWork,
} from "@/infra/db/unit-of-work";

// Wired here once (ADR-0015, ADR-0022, ADR-0030). The user unit of work
// serves the auth use cases (F-AUTH-LOGIN) and the user's memberships, the
// tenant one the tenant reads (F-AUTH-RBAC); the platform one gets its first
// use cases in F-PLATFORM-CONSOLE.
export const tenantUnitOfWork = drizzleTenantUnitOfWork(getDb);
export const platformUnitOfWork = drizzlePlatformUnitOfWork(getDb);
export const userUnitOfWork = drizzleUserUnitOfWork(getDb);
