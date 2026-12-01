import type { AuthIdentity } from "@/core/auth/identity";

/** How a request authenticated (ADR-0029); null without credentials. */
export type AuthMethod = "cookie" | "bearer";

/** Hono environment of every `/api/v1` handler. */
export type ApiEnv = {
  Variables: {
    requestId: string;
    /** Set by `authenticate`: the verified identity, or null. */
    identity: AuthIdentity | null;
    /** The verified access token behind `identity`, for calls on the user's behalf. */
    accessToken: string | null;
    authMethod: AuthMethod | null;
  };
};
