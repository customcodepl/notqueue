import type { AuthProvider } from "../ports/auth-provider";

export type SignOut = (accessToken: string | null) => Promise<void>;

/** Revokes the session behind `accessToken`; without one there is nothing to revoke. */
export function signOut(deps: { provider: AuthProvider }): SignOut {
  return async (accessToken) => {
    if (accessToken) await deps.provider.signOut(accessToken);
  };
}
