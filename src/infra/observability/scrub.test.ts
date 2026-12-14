import type { ErrorEvent } from "@sentry/nextjs";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { describe, expect, it } from "vitest";

import {
  scrubBreadcrumb,
  scrubEvent,
  stripQueryParams,
  stripUrl,
} from "./scrub";

describe("stripUrl", () => {
  it("drops the query string and fragment", () => {
    expect(stripUrl("https://app.test/q/abc?phone=123#x")).toBe(
      "https://app.test/q/abc",
    );
    expect(stripUrl("/status#token")).toBe("/status");
  });

  it("keeps a URL without query or fragment", () => {
    expect(stripUrl("https://app.test/")).toBe("https://app.test/");
  });
});

describe("stripQueryParams", () => {
  const query = 'insert into "invitations" ("email", "name") values ($1, $2)';

  it("drops the parameter values of Drizzle's failed-query message", () => {
    const error = new DrizzleQueryError(
      query,
      ["jan@example.com", "Jan Kowalski"],
      new Error("duplicate key value violates unique constraint"),
    );

    const stripped = stripQueryParams(error.message);

    expect(stripped).toBe(`Failed query: ${query}`);
    expect(stripped).not.toMatch(/jan@example\.com|Kowalski/);
  });

  it("keeps a message without parameters", () => {
    expect(stripQueryParams("boom")).toBe("boom");
  });
});

describe("scrubEvent", () => {
  const event: ErrorEvent = {
    type: undefined,
    message: "boom",
    exception: {
      values: [{ type: "Error", stacktrace: { frames: [{ lineno: 1 }] } }],
    },
    user: { id: "u1", email: "jan@example.com", ip_address: "10.0.0.1" },
    request: {
      url: "https://app.test/join?email=jan%40example.com",
      query_string: "email=jan%40example.com",
      cookies: { session: "secret" },
      headers: { authorization: "Bearer secret", cookie: "session=secret" },
      data: { phone: "+48123456789" },
      env: { REMOTE_ADDR: "10.0.0.1" },
    },
    breadcrumbs: [
      {
        category: "fetch",
        data: { url: "/api/v1/x?token=abc", method: "GET" },
      },
      { category: "navigation", data: { from: "/a?x=1", to: "/b#t" } },
      { category: "console", message: "log line" },
    ],
  };

  it("removes the user and everything but the stripped request URL", () => {
    const scrubbed = scrubEvent(event);

    expect(scrubbed.user).toBeUndefined();
    expect(scrubbed.request).toEqual({ url: "https://app.test/join" });
  });

  it("drops the session cookies and Bearer tokens of F-AUTH-LOGIN", () => {
    const scrubbed = scrubEvent({
      ...event,
      request: {
        url: "https://app.test/api/v1/me",
        cookies: { "__Host-nq_at": "access", "__Host-nq_rt": "refresh" },
        headers: {
          cookie: "__Host-nq_at=access; __Host-nq_rt=refresh",
          authorization: "Bearer access",
        },
      },
    });
    const serialized = JSON.stringify(scrubbed);
    for (const secret of ["nq_at", "nq_rt", "access", "refresh"]) {
      expect(serialized).not.toContain(secret);
    }
  });

  it("strips URLs in breadcrumbs and keeps other fields", () => {
    const scrubbed = scrubEvent(event);

    expect(scrubbed.breadcrumbs).toEqual([
      { category: "fetch", data: { url: "/api/v1/x", method: "GET" } },
      { category: "navigation", data: { from: "/a", to: "/b" } },
      { category: "console", message: "log line" },
    ]);
  });

  it("keeps the message and stack trace", () => {
    const scrubbed = scrubEvent(event);

    expect(scrubbed.message).toBe("boom");
    expect(scrubbed.exception).toEqual(event.exception);
  });

  it("drops query parameters from every error of the cause chain and the message", () => {
    const failed = `Failed query: select 1 where email = $1\nparams: jan@example.com`;
    const scrubbed = scrubEvent({
      type: undefined,
      message: failed,
      exception: {
        values: [
          { type: "error", value: "connection reset" },
          { type: "DrizzleQueryError", value: failed },
          { type: "Error" },
        ],
      },
      breadcrumbs: [
        {
          category: "console",
          message: failed,
          data: {
            arguments: [
              failed,
              42,
              { message: failed, name: "Error", stack: `Error: ${failed}` },
            ],
            logger: "console",
          },
        },
      ],
    });

    expect(JSON.stringify(scrubbed)).not.toContain("jan@example.com");
    expect(scrubbed.exception?.values?.[1]?.value).toBe(
      "Failed query: select 1 where email = $1",
    );
    expect(scrubbed.exception?.values?.[0]?.value).toBe("connection reset");
    expect(scrubbed.breadcrumbs?.[0]?.data?.arguments).toEqual([
      "Failed query: select 1 where email = $1",
      42,
      {
        message: "Failed query: select 1 where email = $1",
        name: "Error",
        stack: "Error: Failed query: select 1 where email = $1",
      },
    ]);
  });

  it("does not mutate the original event", () => {
    const copy = structuredClone(event);
    scrubEvent(event);

    expect(event).toEqual(copy);
  });

  it("leaves an event without request or breadcrumbs as is", () => {
    const minimal: ErrorEvent = { type: undefined, message: "x" };

    expect(scrubEvent(minimal)).toEqual(minimal);
  });
});

describe("scrubBreadcrumb", () => {
  it("keeps only the stripped name, message, stack and cause of a logged DrizzleQueryError", () => {
    const email = "jan@example.com";
    const cause = Object.assign(
      new Error('duplicate key value violates unique constraint "x"'),
      { code: "23505", detail: `Key (email)=(${email}) already exists.` },
    );
    const error = new DrizzleQueryError(
      "insert into invitations values ($1)",
      [email],
      cause,
    );

    const crumb = scrubBreadcrumb({
      category: "console",
      data: { arguments: [error, { nested: { error } }] },
    });

    expect(JSON.stringify(crumb)).not.toContain(email);
    expect(crumb.data?.arguments?.[0]).toEqual({
      name: "Error",
      message: "Failed query: insert into invitations values ($1)",
      stack: "Error: Failed query: insert into invitations values ($1)",
      cause: {
        name: "Error",
        message: 'duplicate key value violates unique constraint "x"',
        stack: expect.any(String),
      },
    });
  });

  it("keeps other class instances as they are", () => {
    const map = new Map([["k", 1]]);
    const crumb = scrubBreadcrumb({ data: { arguments: [map] } });

    expect(crumb.data?.arguments?.[0]).toBe(map);
  });

  it("ignores non-string URL fields", () => {
    const crumb = { data: { url: 42, status_code: 500 } };

    expect(scrubBreadcrumb(crumb)).toEqual(crumb);
  });
});
