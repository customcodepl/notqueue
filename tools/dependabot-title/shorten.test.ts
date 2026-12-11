import { describe, expect, it } from "vitest";

import { MAX_HEADER_LENGTH, shortenDependabotTitle } from "./shorten";

describe("shortenDependabotTitle", () => {
  it("leaves a title that fits", () => {
    const title = "build(deps): bump fast-uri from 3.1.8 to 3.1.9";
    expect(shortenDependabotTitle(title)).toBe(title);
  });

  it("drops the group of a grouped security update", () => {
    expect(
      shortenDependabotTitle(
        "ci: bump fast-uri from 3.1.8 to 3.1.9 in the npm_and_yarn group across 1 directory",
      ),
    ).toBe("ci: bump fast-uri from 3.1.8 to 3.1.9");
  });

  it("drops the directory", () => {
    expect(
      shortenDependabotTitle(
        "ci: bump actions/setup-node from 7.1.0 to 7.2.0 in /.github/actions/setup",
      ),
    ).toBe("ci: bump actions/setup-node from 7.1.0 to 7.2.0");
  });

  it("drops the old version when the rest is still too long", () => {
    const shortened = shortenDependabotTitle(
      "build(deps): bump @opentelemetry/instrumentation-http from 0.203.0 to 0.204.0",
    );
    expect(shortened).toBe(
      "build(deps): bump @opentelemetry/instrumentation-http to 0.204.0",
    );
    expect(shortened.length).toBeLessThanOrEqual(MAX_HEADER_LENGTH);
  });
});
