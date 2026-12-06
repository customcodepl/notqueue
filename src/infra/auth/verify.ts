import {
  createRemoteJWKSet,
  errors,
  jwtVerify,
  type JWTVerifyGetKey,
} from "jose";

import {
  AuthUnavailableError,
  type AccessTokenVerifier,
} from "@/application/ports/auth-provider";
import { parseUserId, type AuthIdentity } from "@/core/auth/identity";
import { isUuid } from "@/core/tenancy/ids";
import type { Clock } from "@/core/time/clock";

/** Supabase access tokens are for this audience. */
export const ACCESS_TOKEN_AUDIENCE = "authenticated";

/** Asymmetric only (ADR-0029): HS256 would need the shared secret. */
const ALGORITHMS = ["ES256", "RS256"];

/** Small allowance for clock skew between Supabase and the function. */
const CLOCK_TOLERANCE_SECONDS = 5;

export function issuerFor(supabaseUrl: string): string {
  return `${supabaseUrl}/auth/v1`;
}

/** The project's JWKS, fetched on first use and cached by jose. */
export function remoteJwks(supabaseUrl: string): JWTVerifyGetKey {
  return createRemoteJWKSet(
    new URL(`${issuerFor(supabaseUrl)}/.well-known/jwks.json`),
    { timeoutDuration: 3000, cooldownDuration: 30_000 },
  );
}

/** Failures of the key set itself, not of the token: the provider is unreachable. */
function isKeySetFailure(error: unknown): boolean {
  return (
    error instanceof errors.JWKSTimeout ||
    error instanceof errors.JWKSInvalid ||
    error instanceof TypeError
  );
}

/**
 * Verifies Supabase access tokens locally against the project's JWKS
 * (ADR-0029): signature, issuer, audience and expiry against `clock`.
 */
export function jwksAccessTokenVerifier(options: {
  supabaseUrl: string;
  clock: Clock;
  keys?: JWTVerifyGetKey;
}): AccessTokenVerifier {
  const keys = options.keys ?? remoteJwks(options.supabaseUrl);
  const issuer = issuerFor(options.supabaseUrl);
  return {
    async verify(accessToken): Promise<AuthIdentity | null> {
      try {
        const { payload } = await jwtVerify(accessToken, keys, {
          issuer,
          audience: ACCESS_TOKEN_AUDIENCE,
          algorithms: ALGORITHMS,
          currentDate: options.clock.now(),
          clockTolerance: CLOCK_TOLERANCE_SECONDS,
          requiredClaims: ["sub", "exp"],
        });
        const { sub, email, session_id: sessionId } = payload;
        if (
          !isUuid(sub) ||
          typeof email !== "string" ||
          typeof sessionId !== "string"
        ) {
          return null;
        }
        return { userId: parseUserId(sub), email, sessionId };
      } catch (error) {
        if (isKeySetFailure(error)) {
          throw new AuthUnavailableError({ cause: error });
        }
        // Expired, forged, wrong issuer or audience, malformed: not signed in.
        return null;
      }
    },
  };
}
