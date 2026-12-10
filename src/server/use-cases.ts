import { listMyMemberships } from "@/application/authz/list-my-memberships";

import { userUnitOfWork } from "./units-of-work";

// Use cases shared by the API and Server Components, wired once (ADR-0015).
// Pages call them with the identity from `getAuthContext()`, so they get the
// same checks as `/api/v1` (ADR-0032).

export const myMemberships = listMyMemberships({ users: userUnitOfWork });
