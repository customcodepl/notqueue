import type { AuthAdmin } from "@/application/ports/auth-admin";
import type {
  AccessTokenVerifier,
  AuthProvider,
} from "@/application/ports/auth-provider";
import { supabaseAuthAdmin } from "@/infra/auth/admin";
import { readAuthAdminConfig, readAuthConfig } from "@/infra/auth/env";
import { supabaseAuthProvider } from "@/infra/auth/supabase-auth";
import { jwksAccessTokenVerifier } from "@/infra/auth/verify";
import { systemClock } from "@/infra/time/system-clock";

// Supabase Auth for the API and Server Components (ADR-0029). Built on first
// use, so importing the composition root reads no environment variables and
// `next build` works without them (as with the database, F-FOUND-API).

let adapters: { verifier: AccessTokenVerifier; provider: AuthProvider } | null =
  null;

function get() {
  if (!adapters) {
    const config = readAuthConfig();
    adapters = {
      verifier: jwksAccessTokenVerifier({
        supabaseUrl: config.url,
        clock: systemClock,
      }),
      provider: supabaseAuthProvider(config),
    };
  }
  return adapters;
}

export const accessTokenVerifier: AccessTokenVerifier = {
  verify: (token) => get().verifier.verify(token),
};

export const authProvider: AuthProvider = {
  signInWithPassword: (email, password) =>
    get().provider.signInWithPassword(email, password),
  sendSignInLink: (request) => get().provider.sendSignInLink(request),
  sendPasswordReset: (request) => get().provider.sendPasswordReset(request),
  completeEmailLink: (tokenHash, type) =>
    get().provider.completeEmailLink(tokenHash, type),
  refresh: (refreshToken) => get().provider.refresh(refreshToken),
  signOut: (accessToken) => get().provider.signOut(accessToken),
  updatePassword: (accessToken, password) =>
    get().provider.updatePassword(accessToken, password),
};

let admin: AuthAdmin | null = null;

/** The secret-key admin port (ADR-0038), built on first use like the rest. */
export const authAdmin: AuthAdmin = {
  findUserIdByEmail: (email) => {
    admin ??= supabaseAuthAdmin(readAuthAdminConfig());
    return admin.findUserIdByEmail(email);
  },
  createConfirmedUser: (email, password) => {
    admin ??= supabaseAuthAdmin(readAuthAdminConfig());
    return admin.createConfirmedUser(email, password);
  },
};
