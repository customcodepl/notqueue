// Calls from the auth, invitation and operator screens to `/api/v1` (ADR-0029). The browser sends the
// session cookies and the Origin header itself; errors come back as the
// problem `code`, which the screens translate (ADR-0014).

export type FieldError = { path: string; code: string };

export type ApiCallResult =
  | { ok: true; status: number; data: unknown }
  | { ok: false; status: number; code: string; errors: FieldError[] };

/** Codes the screens have a message for; anything else reads as `internal_error`. */
export const ERROR_MESSAGE_CODES = [
  "validation_failed",
  "internal_error",
  "service_unavailable",
  "unauthenticated",
  "invalid_credentials",
  "email_not_confirmed",
  "origin_mismatch",
  "rate_limited",
  "auth_unavailable",
  "forbidden",
  "not_found",
  "invitation_not_found",
  "invitation_expired",
  "invitation_closed",
  "invitation_pending",
  "invitation_limit_reached",
  "already_member",
  "account_exists",
  "invitation_email_mismatch",
  "email_unavailable",
  "organization_suspended",
  "venue_slug_taken",
] as const;

export type ErrorMessageCode = (typeof ERROR_MESSAGE_CODES)[number];

export function errorMessageCode(code: string): ErrorMessageCode {
  return (ERROR_MESSAGE_CODES as readonly string[]).includes(code)
    ? (code as ErrorMessageCode)
    : "internal_error";
}

export async function callApi(
  path: string,
  init: {
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<ApiCallResult> {
  let response: Response;
  try {
    response = await fetchImpl(`/api/v1${path}`, {
      method: init.method,
      credentials: "same-origin",
      headers:
        init.body === undefined
          ? undefined
          : { "Content-Type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    return { ok: false, status: 0, code: "service_unavailable", errors: [] };
  }
  if (response.ok) {
    const data: unknown =
      response.status === 204 ? null : await response.json().catch(() => null);
    return { ok: true, status: response.status, data };
  }

  const problem = (await response.json().catch(() => null)) as {
    code?: unknown;
    errors?: unknown;
  } | null;
  return {
    ok: false,
    status: response.status,
    code: typeof problem?.code === "string" ? problem.code : "internal_error",
    errors: Array.isArray(problem?.errors)
      ? (problem.errors as unknown[]).filter(isFieldError)
      : [],
  };
}

function isFieldError(value: unknown): value is FieldError {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as FieldError).path === "string" &&
    typeof (value as FieldError).code === "string"
  );
}
