import type { Breadcrumb, ErrorEvent } from "@sentry/nextjs";

// Removes PII from Sentry events before they leave the process (CLAUDE.md: no
// PII in Sentry). A second line of defence behind the SDK's dataCollection
// settings; pure, with type-only SDK imports.

// Breadcrumb data keys that hold URLs (navigation, fetch, xhr).
const URL_KEYS = ["url", "from", "to"] as const;

/** Drops the query string and fragment, which may carry tokens or contact data. */
export function stripUrl(url: string): string {
  const end = url.search(/[?#]/);
  return end === -1 ? url : url.slice(0, end);
}

// Drizzle wraps every failed query in DrizzleQueryError, whose message is
// "Failed query: <sql>\nparams: <values>": the values are the row's data
// (emails, names). The SQL keeps only $n placeholders.
const QUERY_PARAMS = "\nparams:";

/** Drops a failed query's parameter values from an error message. */
export function stripQueryParams(text: string): string {
  const at = text.indexOf(QUERY_PARAMS);
  return at === -1 ? text : text.slice(0, at);
}

// Logged arguments arrive as they were passed to console, before the SDK
// normalizes them: a DrizzleQueryError keeps its own `query`, `params` and
// `cause` (a pg error, whose `detail` repeats the values).
const MAX_DEPTH = 5;

function isPlainObject(value: object): boolean {
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function stripQueryParamsDeep(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return stripQueryParams(value);
  if (depth >= MAX_DEPTH || value === null || typeof value !== "object") {
    return value;
  }
  // An error keeps only its name, message, stack and cause: any other own
  // field may hold the row's data.
  if (value instanceof Error) {
    return {
      name: value.name,
      message: stripQueryParams(value.message),
      ...(value.stack === undefined
        ? {}
        : { stack: stripQueryParams(value.stack) }),
      ...(value.cause === undefined
        ? {}
        : { cause: stripQueryParamsDeep(value.cause, depth + 1) }),
    };
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripQueryParamsDeep(item, depth + 1));
  }
  // Other class instances (Map, Event…) keep their prototype for the SDK's
  // serializer.
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      stripQueryParamsDeep(item, depth + 1),
    ]),
  );
}

export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  const scrubbed = { ...breadcrumb };
  // Console breadcrumbs carry logged errors' messages.
  if (breadcrumb.message !== undefined) {
    scrubbed.message = stripQueryParams(breadcrumb.message);
  }
  if (!breadcrumb.data) return scrubbed;

  const data = { ...breadcrumb.data };
  for (const key of URL_KEYS) {
    const value: unknown = data[key];
    if (typeof value === "string") data[key] = stripUrl(value);
  }
  // The console integration also keeps the logged arguments.
  if (data.arguments !== undefined) {
    data.arguments = stripQueryParamsDeep(data.arguments);
  }
  return { ...scrubbed, data };
}

export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const scrubbed: ErrorEvent = { ...event };
  delete scrubbed.user;

  if (event.request) {
    // Only the URL without its query survives; headers, cookies and bodies
    // can all contain personal data.
    scrubbed.request = event.request.url
      ? { url: stripUrl(event.request.url) }
      : {};
  }

  if (event.message !== undefined) {
    scrubbed.message = stripQueryParams(event.message);
  }

  // One value per error in the cause chain (the SDK's linked errors).
  if (event.exception?.values) {
    scrubbed.exception = {
      ...event.exception,
      values: event.exception.values.map((exception) =>
        exception.value === undefined
          ? exception
          : { ...exception, value: stripQueryParams(exception.value) },
      ),
    };
  }

  if (event.breadcrumbs) {
    scrubbed.breadcrumbs = event.breadcrumbs.map(scrubBreadcrumb);
  }

  return scrubbed;
}
