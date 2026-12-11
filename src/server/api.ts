import { createApi } from "@/api/app";
import { changePassword } from "@/application/auth/change-password";
import {
  completeEmailLink,
  sendPasswordReset,
  sendSignInLink,
} from "@/application/auth/email-links";
import { getMe } from "@/application/auth/get-me";
import { signInWithPassword } from "@/application/auth/sign-in";
import { signOut } from "@/application/auth/sign-out";
import { checkHealth } from "@/application/health/check-health";
import {
  acceptInvitation,
  previewInvitation,
} from "@/application/invitations/accept-invitation";
import {
  createInvitation,
  resendInvitation,
  revokeInvitation,
} from "@/application/invitations/manage-invitations";
import { createTenant } from "@/application/platform/create-tenant";
import { isOperator } from "@/application/platform/is-operator";
import {
  inviteOrganizationAdmin,
  resendOrganizationInvitation,
  revokeOrganizationInvitation,
} from "@/application/platform/organization-invitations";
import {
  addVenue,
  getOrganizationDetails,
  listOrganizations,
  setVenueStatus,
  updateOrganization,
} from "@/application/platform/organizations";
import { getVenue } from "@/application/tenancy/get-venue";
import { getDb } from "@/infra/db/client";
import { drizzleDatabaseHealth } from "@/infra/db/database-health";
import { reportErrorToSentry } from "@/infra/observability/report-error";
import { systemClock } from "@/infra/time/system-clock";

import { randomBytes } from "node:crypto";

import { accessTokenVerifier, authAdmin, authProvider } from "./auth";
import { buildInfo } from "./build-info";
import { invitationMailer } from "./email";
import {
  platformUnitOfWork,
  tenantUnitOfWork,
  userUnitOfWork,
} from "./units-of-work";
import { myMemberships, organization, pendingInvitations } from "./use-cases";

// The composition root (ADR-0015): the only place that wires infra adapters
// into use cases and the API. Nothing here touches the database at import.

const signIn = signInWithPassword({
  provider: authProvider,
  users: userUnitOfWork,
});
const invitations = {
  tenants: tenantUnitOfWork,
  admin: authAdmin,
  mailer: invitationMailer,
  randomBytes: (size: number) => new Uint8Array(randomBytes(size)),
};

const platform = {
  platform: platformUnitOfWork,
  admin: authAdmin,
  mailer: invitationMailer,
  randomBytes: invitations.randomBytes,
};

export const api = createApi({
  reportError: reportErrorToSentry,
  checkHealth: checkHealth({
    database: drizzleDatabaseHealth(getDb),
    clock: systemClock,
  }),
  // Literal process.env reads, so Next.js can inline NOTQUEUE_COMMIT_SHA.
  build: buildInfo({
    NOTQUEUE_COMMIT_SHA: process.env.NOTQUEUE_COMMIT_SHA,
    VERCEL_REGION: process.env.VERCEL_REGION,
  }),
  clock: systemClock,
  auth: { verifier: accessTokenVerifier, provider: authProvider },
  signIn,
  signOut: signOut({ provider: authProvider }),
  getMe: getMe({ users: userUnitOfWork }),
  sendSignInLink: sendSignInLink({ provider: authProvider }),
  sendPasswordReset: sendPasswordReset({ provider: authProvider }),
  completeEmailLink: completeEmailLink({
    provider: authProvider,
    users: userUnitOfWork,
  }),
  changePassword: changePassword({ provider: authProvider }),
  listMyMemberships: myMemberships,
  getOrganization: organization,
  getVenue: getVenue({ tenants: tenantUnitOfWork }),
  createInvitation: createInvitation(invitations),
  listInvitations: pendingInvitations,
  resendInvitation: resendInvitation(invitations),
  revokeInvitation: revokeInvitation(invitations),
  previewInvitation: previewInvitation(invitations),
  acceptInvitation: acceptInvitation({ ...invitations, signIn }),
  isOperator: isOperator({ users: userUnitOfWork }),
  listOrganizations: listOrganizations(platform),
  createTenant: createTenant(platform),
  getOrganizationDetails: getOrganizationDetails(platform),
  updateOrganization: updateOrganization(platform),
  addVenue: addVenue(platform),
  setVenueStatus: setVenueStatus(platform),
  inviteOrganizationAdmin: inviteOrganizationAdmin(platform),
  resendOrganizationInvitation: resendOrganizationInvitation(platform),
  revokeOrganizationInvitation: revokeOrganizationInvitation(platform),
});
