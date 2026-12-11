import type { ContentfulStatusCode } from "hono/utils/http-status";

// The registry of problem codes (ADR-0014). Clients translate by `code`;
// `title` is English and meant for developers only.
const PROBLEMS = {
  validation_failed: { status: 400, title: "Request validation failed" },
  unauthenticated: { status: 401, title: "Authentication required" },
  invalid_credentials: { status: 401, title: "Invalid email or password" },
  email_not_confirmed: { status: 403, title: "Email address not confirmed" },
  origin_mismatch: { status: 403, title: "Request origin not allowed" },
  forbidden: { status: 403, title: "Permission denied" },
  organization_suspended: {
    status: 403,
    title: "The organization is suspended",
  },
  not_found: { status: 404, title: "Resource not found" },
  invitation_not_found: { status: 404, title: "Invitation not found" },
  invitation_expired: { status: 410, title: "Invitation expired" },
  invitation_closed: {
    status: 410,
    title: "Invitation already accepted or revoked",
  },
  invitation_pending: {
    status: 409,
    title: "An invitation to this address is pending",
  },
  invitation_limit_reached: {
    status: 409,
    title: "Too many pending invitations",
  },
  already_member: { status: 409, title: "Already a member" },
  venue_slug_taken: { status: 409, title: "Venue slug already taken" },
  account_exists: { status: 409, title: "The address has an account" },
  invitation_email_mismatch: {
    status: 403,
    title: "Signed in as another address than the invited one",
  },
  rate_limited: { status: 429, title: "Too many requests" },
  internal_error: { status: 500, title: "Internal server error" },
  service_unavailable: { status: 503, title: "Service unavailable" },
  auth_unavailable: {
    status: 503,
    title: "Authentication service unavailable",
  },
  email_unavailable: { status: 503, title: "Email can't be sent now" },
} as const satisfies Record<
  string,
  { status: ContentfulStatusCode; title: string }
>;

export type ProblemCode = keyof typeof PROBLEMS;

export const PROBLEM_CODES = Object.keys(PROBLEMS) as [
  ProblemCode,
  ...ProblemCode[],
];

export const PROBLEM_CONTENT_TYPE = "application/problem+json";

/** One failed field of a validation error, e.g. `query.date`. */
export interface ProblemFieldError {
  path: string;
  code: string;
}

/** Throw from a route or use case adapter to answer with a problem. */
export class ApiProblem extends Error {
  readonly code: ProblemCode;
  readonly status: ContentfulStatusCode;
  /** Sent to the client: must never contain PII. */
  readonly detail: string | undefined;
  readonly errors: ProblemFieldError[] | undefined;

  constructor(
    code: ProblemCode,
    options: {
      detail?: string;
      errors?: ProblemFieldError[];
      cause?: unknown;
    } = {},
  ) {
    super(PROBLEMS[code].title, { cause: options.cause });
    this.name = "ApiProblem";
    this.code = code;
    this.status = PROBLEMS[code].status;
    this.detail = options.detail;
    this.errors = options.errors;
  }
}

/** The RFC 9457 body; `instance` is the request ID. */
export function toProblemBody(problem: ApiProblem, requestId: string) {
  return {
    type: `urn:notqueue:problem:${problem.code}`,
    title: PROBLEMS[problem.code].title,
    status: problem.status,
    code: problem.code,
    ...(problem.detail === undefined ? {} : { detail: problem.detail }),
    instance: `urn:uuid:${requestId}`,
    ...(problem.errors === undefined ? {} : { errors: problem.errors }),
  };
}
