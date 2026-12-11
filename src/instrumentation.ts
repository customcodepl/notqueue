import * as Sentry from "@sentry/nextjs";

import { captureHonoContextError } from "@/infra/observability/hono";
import { sentryOptions } from "@/infra/observability/sentry";

export function register() {
  Sentry.init({
    ...sentryOptions(process.env.NEXT_PUBLIC_SENTRY_DSN),
    // The API reports its own 5xx errors from onError; Hono's integration
    // would add expected 4xx domain errors as unhandled (Node runtime only).
    ...(process.env.NEXT_RUNTIME === "nodejs"
      ? {
          integrations: [
            Sentry.honoIntegration({
              shouldHandleError: captureHonoContextError,
            }),
          ],
        }
      : {}),
  });
}

export const onRequestError = Sentry.captureRequestError;
