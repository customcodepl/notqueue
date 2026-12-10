// What Sentry's Hono integration captures by itself. The API's `onError`
// already maps every error to problem+json and reports the 5xx ones through
// `reportErrorToSentry`, with the request ID. The integration would also
// capture domain errors that carry no HTTP `status` (e.g. `NotAMemberError`,
// answered 404) as unhandled, and capture each reported 5xx a second time.

/** `shouldHandleError` for Sentry's Hono integration: nothing, see above. */
export function captureHonoContextError(): boolean {
  return false;
}
