import { OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";

import type { ChangePassword } from "@/application/auth/change-password";
import type {
  CompleteEmailLink,
  SendPasswordReset,
  SendSignInLink,
} from "@/application/auth/email-links";
import type { GetMe } from "@/application/auth/get-me";
import type { SignInWithPassword } from "@/application/auth/sign-in";
import type { SignOut } from "@/application/auth/sign-out";
import {
  ForbiddenError,
  NotAMemberError,
  NotFoundError,
  OrganizationSuspendedError,
} from "@/application/authz/errors";
import type { CreateTenant } from "@/application/platform/create-tenant";
import { NotAPlatformAdminError } from "@/application/platform/errors";
import type { IsOperator } from "@/application/platform/is-operator";
import type {
  InviteOrganizationAdmin,
  ResendOrganizationInvitation,
  RevokeOrganizationInvitation,
} from "@/application/platform/organization-invitations";
import type {
  AddVenue,
  GetOrganizationDetails,
  ListOrganizations,
  SetVenueStatus,
  UpdateOrganization,
} from "@/application/platform/organizations";
import type { ListMyMemberships } from "@/application/authz/list-my-memberships";
import type { CheckHealth } from "@/application/health/check-health";
import type {
  AcceptInvitation,
  PreviewInvitation,
} from "@/application/invitations/accept-invitation";
import type {
  CreateInvitation,
  ListInvitations,
  ResendInvitation,
  RevokeInvitation,
} from "@/application/invitations/manage-invitations";
import {
  AuthUnavailableError,
  type AccessTokenVerifier,
  type AuthProvider,
} from "@/application/ports/auth-provider";
import type { ErrorReporter } from "@/application/ports/error-reporter";
import type { GetOrganization } from "@/application/tenancy/get-organization";
import type { GetVenue } from "@/application/tenancy/get-venue";
import type { Clock } from "@/core/time/clock";

import type { ApiEnv } from "./context";
import { authenticate } from "./middleware/authenticate";
import { noStore } from "./middleware/no-store";
import { originCheck } from "./middleware/origin-check";
import { requireOperator } from "./middleware/require-operator";
import { requestId, requestIdOf } from "./middleware/request-id";
import { ApiProblem, PROBLEM_CONTENT_TYPE, toProblemBody } from "./problems";
import {
  refreshHandler,
  refreshRoute,
  signInHandler,
  signInRoute,
  signOutHandler,
  signOutRoute,
} from "./routes/auth";
import {
  callbackHandler,
  callbackRoute,
  emailLinkHandler,
  emailLinkRoute,
  passwordResetHandler,
  passwordResetRoute,
} from "./routes/email-links";
import { type BuildInfo, healthHandler, healthRoute } from "./routes/health";
import {
  acceptInvitationHandler,
  acceptInvitationRoute,
  createInvitationHandler,
  createInvitationRoute,
  listInvitationsHandler,
  listInvitationsRoute,
  previewInvitationHandler,
  previewInvitationRoute,
  resendInvitationHandler,
  resendInvitationRoute,
  revokeInvitationHandler,
  revokeInvitationRoute,
} from "./routes/invitations";
import {
  changePasswordHandler,
  changePasswordRoute,
  meHandler,
  meRoute,
} from "./routes/me";
import { myMembershipsHandler, myMembershipsRoute } from "./routes/memberships";
import { OPENAPI_DOCUMENT } from "./routes/openapi";
import {
  organizationHandler,
  organizationRoute,
  venueHandler,
  venueRoute,
} from "./routes/organizations";
import {
  addVenueHandler,
  addVenueRoute,
  createTenantHandler,
  createTenantRoute,
  getOrganizationHandler,
  getOrganizationRoute,
  inviteAdminHandler,
  inviteAdminRoute,
  listOrganizationsHandler,
  listOrganizationsRoute,
  resendAdminInvitationHandler,
  resendAdminInvitationRoute,
  revokeAdminInvitationHandler,
  revokeAdminInvitationRoute,
  updateOrganizationHandler,
  updateOrganizationRoute,
  updateVenueHandler,
  updateVenueRoute,
} from "./routes/platform";

export const API_BASE_PATH = "/api/v1";

/** Everything the API needs from outside; wired in `src/server/` (ADR-0015). */
export interface ApiDeps {
  reportError: ErrorReporter;
  checkHealth: CheckHealth;
  build: BuildInfo;
  clock: Clock;
  /** Supabase Auth behind ports (ADR-0029). */
  auth: { verifier: AccessTokenVerifier; provider: AuthProvider };
  signIn: SignInWithPassword;
  signOut: SignOut;
  getMe: GetMe;
  sendSignInLink: SendSignInLink;
  sendPasswordReset: SendPasswordReset;
  completeEmailLink: CompleteEmailLink;
  changePassword: ChangePassword;
  /** Memberships and tenant reads (F-AUTH-RBAC, ADR-0032). */
  listMyMemberships: ListMyMemberships;
  getOrganization: GetOrganization;
  getVenue: GetVenue;
  /** Invitations (F-AUTH-INVITES, ADR-0036). */
  createInvitation: CreateInvitation;
  listInvitations: ListInvitations;
  resendInvitation: ResendInvitation;
  revokeInvitation: RevokeInvitation;
  previewInvitation: PreviewInvitation;
  acceptInvitation: AcceptInvitation;
  /** The operator console (F-PLATFORM-CONSOLE, ADR-0039). */
  isOperator: IsOperator;
  listOrganizations: ListOrganizations;
  createTenant: CreateTenant;
  getOrganizationDetails: GetOrganizationDetails;
  updateOrganization: UpdateOrganization;
  addVenue: AddVenue;
  setVenueStatus: SetVenueStatus;
  inviteOrganizationAdmin: InviteOrganizationAdmin;
  resendOrganizationInvitation: ResendOrganizationInvitation;
  revokeOrganizationInvitation: RevokeOrganizationInvitation;
}

const VALIDATION_TARGETS: Record<string, string> = {
  json: "body",
  form: "body",
};

function problemResponse(c: Context, problem: ApiProblem): Response {
  const body = toProblemBody(problem, requestIdOf(c));
  return c.body(JSON.stringify(body), problem.status, {
    "Content-Type": PROBLEM_CONTENT_TYPE,
  });
}

/** The `/api/v1` app: routes register on it with `app.openapi(route, handler)`. */
export function createApi(deps: ApiDeps) {
  const app = new OpenAPIHono<ApiEnv>({
    // Zod failures of route schemas become `validation_failed`.
    defaultHook: (result) => {
      if (result.success) return;
      const target = VALIDATION_TARGETS[result.target] ?? result.target;
      throw new ApiProblem("validation_failed", {
        errors: result.error.issues.map((issue) => ({
          path: [target, ...issue.path.map(String)].join("."),
          code: issue.code,
        })),
      });
    },
  }).basePath(API_BASE_PATH);

  // Authentication right after the request ID (F-FOUND-API plan); the
  // Origin check needs to know whether the request used cookies.
  app.use(
    "*",
    requestId,
    noStore,
    authenticate({ ...deps.auth, clock: deps.clock }),
    originCheck,
  );

  // Hono answers an unsupported method on a known path with 404 as well.
  app.notFound((c) => problemResponse(c, new ApiProblem("not_found")));

  app.onError((error, c) => {
    let problem: ApiProblem;
    if (error instanceof ApiProblem) {
      problem = error;
    } else if (
      error instanceof NotAMemberError ||
      error instanceof NotFoundError ||
      error instanceof NotAPlatformAdminError
    ) {
      // A non-member learns nothing about the organization (ADR-0033), a
      // non-operator nothing about the console (ADR-0039).
      problem = new ApiProblem("not_found");
    } else if (error instanceof ForbiddenError) {
      problem = new ApiProblem("forbidden");
    } else if (error instanceof OrganizationSuspendedError) {
      // Members, and holders of a valid invitation link, only (ADR-0041).
      problem = new ApiProblem("organization_suspended");
    } else if (error instanceof AuthUnavailableError) {
      problem = new ApiProblem("auth_unavailable", { cause: error });
    } else if (error instanceof HTTPException && error.status === 400) {
      // E.g. a malformed JSON body, rejected before the schema runs.
      problem = new ApiProblem("validation_failed", { errors: [] });
    } else {
      // Generic answer: no message or stack reaches the client.
      problem = new ApiProblem("internal_error", { cause: error });
    }
    if (problem.status >= 500) {
      deps.reportError(problem.cause ?? problem, {
        requestId: requestIdOf(c),
      });
    }
    return problemResponse(c, problem);
  });

  app.openapi(healthRoute, healthHandler(deps));
  app.openapi(signInRoute, signInHandler(deps));
  app.openapi(signOutRoute, signOutHandler(deps));
  app.openapi(refreshRoute, refreshHandler);
  app.openapi(emailLinkRoute, emailLinkHandler(deps));
  app.openapi(passwordResetRoute, passwordResetHandler(deps));
  app.openapi(callbackRoute, callbackHandler(deps));
  app.openapi(meRoute, meHandler(deps));
  app.openapi(changePasswordRoute, changePasswordHandler(deps));
  app.openapi(myMembershipsRoute, myMembershipsHandler(deps));
  app.openapi(organizationRoute, organizationHandler(deps));
  app.openapi(venueRoute, venueHandler(deps));
  app.openapi(createInvitationRoute, createInvitationHandler(deps));
  app.openapi(listInvitationsRoute, listInvitationsHandler(deps));
  // Before revoke: the isolation suite runs routes in this order, and its
  // positive call on each uses the same seeded invitation.
  app.openapi(resendInvitationRoute, resendInvitationHandler(deps));
  app.openapi(revokeInvitationRoute, revokeInvitationHandler(deps));
  app.openapi(previewInvitationRoute, previewInvitationHandler(deps));
  app.openapi(acceptInvitationRoute, acceptInvitationHandler(deps));

  // Operator routes (ADR-0039): the guard runs before each route's own
  // middleware and validation, so a non-operator gets 404 for any request.
  app.use("/platform/*", requireOperator(deps.isOperator));
  app.openapi(listOrganizationsRoute, listOrganizationsHandler(deps));
  app.openapi(createTenantRoute, createTenantHandler(deps));
  app.openapi(getOrganizationRoute, getOrganizationHandler(deps));
  app.openapi(updateOrganizationRoute, updateOrganizationHandler(deps));
  app.openapi(addVenueRoute, addVenueHandler(deps));
  app.openapi(updateVenueRoute, updateVenueHandler(deps));
  app.openapi(inviteAdminRoute, inviteAdminHandler(deps));
  // Before revoke, as for the tenant routes (isolation suite order).
  app.openapi(resendAdminInvitationRoute, resendAdminInvitationHandler(deps));
  app.openapi(revokeAdminInvitationRoute, revokeAdminInvitationHandler(deps));
  app.doc31("/openapi.json", OPENAPI_DOCUMENT);

  return app;
}

export type Api = ReturnType<typeof createApi>;
