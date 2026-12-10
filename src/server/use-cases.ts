import { listMyMemberships } from "@/application/authz/list-my-memberships";
import { listInvitations } from "@/application/invitations/manage-invitations";
import { getOrganization } from "@/application/tenancy/get-organization";

import { tenantUnitOfWork, userUnitOfWork } from "./units-of-work";

// Use cases shared by the API and Server Components, wired once (ADR-0015).
// Pages call them with the identity from `getAuthContext()`, so they get the
// same checks as `/api/v1` (ADR-0032).

export const myMemberships = listMyMemberships({ users: userUnitOfWork });
export const organization = getOrganization({ tenants: tenantUnitOfWork });
export const pendingInvitations = listInvitations({
  tenants: tenantUnitOfWork,
});
