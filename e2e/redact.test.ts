import { describe, expect, it } from "vitest";

import { redact, REDACTED } from "./redact";

describe("redact", () => {
  it("removes the headers of a failed request's call log", () => {
    const message = [
      "apiRequestContext.get: Timeout 1500ms exceeded.",
      "Call log:",
      "  - → GET https://preview.example/api/v1/orgs",
      "    - user-agent: Playwright/1.64.0",
      "    - x-vercel-protection-bypass: SECRETHEADER",
      "    - cookie: _vercel_jwt=SECRETCOOKIE; sb-abc-auth-token.0=SESSION0",
      "    - Authorization: Bearer TOKEN",
    ].join("\n");

    const redacted = redact(message);

    expect(redacted).not.toMatch(/SECRET|SESSION|TOKEN/);
    expect(redacted).toContain(`- cookie: ${REDACTED}`);
    expect(redacted).toContain(`- x-vercel-protection-bypass: ${REDACTED}`);
    expect(redacted).toContain("- user-agent: Playwright/1.64.0");
    expect(redacted).toContain("GET https://preview.example/api/v1/orgs");
  });

  it("removes session cookies wherever they appear", () => {
    expect(
      redact('{"name":"x","set":"_vercel_jwt=abc.def; sb-ref-auth-token=eyJ"}'),
    ).not.toMatch(/abc\.def|eyJ/);
    expect(redact('"cookie": "a=b"')).toBe(`"cookie": ${REDACTED}`);
  });

  it("removes a value that colors split", () => {
    const diff = 'Received: "_vercel_jwt=ab\u001b[7mcdTOKEN\u001b[27m"';
    expect(redact(diff)).toBe(`Received: "_vercel_jwt=${REDACTED}"`);
    expect(redact("\u001b[2m  - cookie: a=b\u001b[22m")).toBe(
      `  - cookie: ${REDACTED}`,
    );
  });

  it("leaves other text alone", () => {
    const text = "Expected: 200\nReceived: 503\n  at e2e/api.spec.ts:24";
    expect(redact(text)).toBe(text);
  });
});
