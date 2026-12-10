import { writeFileSync } from "node:fs";

import { createApi, type ApiDeps } from "./app";
import { OPENAPI_DOCUMENT } from "./routes/openapi";

export const SPEC_PATH = "docs/api/openapi.json";

/** The OpenAPI document as committed; the spec doesn't depend on the deps. */
export function generateSpec(): string {
  const api = createApi({
    reportError: () => {},
    checkHealth: () => Promise.reject(new Error("Not wired for the spec")),
    build: { version: "spec", region: "spec" },
    clock: { now: () => new Date(0) },
    auth: {
      verifier: { verify: () => Promise.resolve(null) },
      provider: new Proxy({} as ApiDeps["auth"]["provider"], {
        get: () => () => Promise.reject(new Error("Not wired for the spec")),
      }),
    },
    signIn: () => Promise.reject(new Error("Not wired for the spec")),
    signOut: () => Promise.resolve(),
    getMe: () => Promise.reject(new Error("Not wired for the spec")),
    sendSignInLink: () => Promise.reject(new Error("Not wired for the spec")),
    sendPasswordReset: () =>
      Promise.reject(new Error("Not wired for the spec")),
    completeEmailLink: () =>
      Promise.reject(new Error("Not wired for the spec")),
    changePassword: () => Promise.reject(new Error("Not wired for the spec")),
    listMyMemberships: () =>
      Promise.reject(new Error("Not wired for the spec")),
    getOrganization: () => Promise.reject(new Error("Not wired for the spec")),
    getVenue: () => Promise.reject(new Error("Not wired for the spec")),
    createInvitation: () => Promise.reject(new Error("Not wired for the spec")),
    listInvitations: () => Promise.reject(new Error("Not wired for the spec")),
    resendInvitation: () => Promise.reject(new Error("Not wired for the spec")),
    revokeInvitation: () => Promise.reject(new Error("Not wired for the spec")),
    previewInvitation: () =>
      Promise.reject(new Error("Not wired for the spec")),
    acceptInvitation: () => Promise.reject(new Error("Not wired for the spec")),
  });
  const document = api.getOpenAPI31Document(OPENAPI_DOCUMENT);
  return `${JSON.stringify(document, null, 2)}\n`;
}

// `pnpm api:spec`: rewrites the snapshot after a contract change.
if (import.meta.url === `file://${process.argv[1]}`) {
  writeFileSync(SPEC_PATH, generateSpec());
  console.log(`Wrote ${SPEC_PATH}.`);
}
