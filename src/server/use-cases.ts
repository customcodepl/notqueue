import { listMyMemberships } from "@/application/authz/list-my-memberships";
import { listInvitations } from "@/application/invitations/manage-invitations";
import { isOperator } from "@/application/platform/is-operator";
import {
  getOrganizationDetails,
  listOrganizations,
} from "@/application/platform/organizations";
import { getOrganization } from "@/application/tenancy/get-organization";

import {
  platformUnitOfWork,
  tenantUnitOfWork,
  userUnitOfWork,
} from "./units-of-work";

// Use cases shared by the API and Server Components, wired once (ADR-0015).
// Pages call them with the identity from `getAuthContext()`, so they get the
// same checks as `/api/v1` (ADR-0032).

export const myMemberships = listMyMemberships({ users: userUnitOfWork });
export const organization = getOrganization({ tenants: tenantUnitOfWork });
export const pendingInvitations = listInvitations({
  tenants: tenantUnitOfWork,
});

/** The operator console (F-PLATFORM-CONSOLE, ADR-0039). */
export const operatorCheck = isOperator({ users: userUnitOfWork });
export const allOrganizations = listOrganizations({
  platform: platformUnitOfWork,
});
export const organizationDetails = getOrganizationDetails({
  platform: platformUnitOfWork,
});
