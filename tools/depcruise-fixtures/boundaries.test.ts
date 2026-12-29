import { spawnSync } from "node:child_process";
import path from "node:path";

import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(import.meta.dirname, "../..");
const fixtureDir = import.meta.dirname;

type CruiseResult = {
  summary: {
    violations: { rule: { name: string }; from: string; to: string }[];
  };
};

function cruiseFixtures(): CruiseResult {
  const result = spawnSync(
    path.join(repoRoot, "node_modules/.bin/depcruise"),
    [
      "src",
      "--config",
      path.join(repoRoot, ".dependency-cruiser.cjs"),
      "--output-type",
      "json",
    ],
    { cwd: fixtureDir, encoding: "utf8" },
  );
  return JSON.parse(result.stdout) as CruiseResult;
}

describe("layer boundary rules", () => {
  it("report exactly one violation per rule in the fixtures", () => {
    const violations = cruiseFixtures()
      .summary.violations.map((v) => `${v.rule.name}: ${v.from}`)
      .sort();

    expect(violations).toEqual([
      "application-imports-db-client: src/application/imports-drizzle.ts",
      "application-imports-outer-layer: src/application/imports-infra.ts",
      "application-or-infra-imports-hono: src/infra/imports-hono.ts",
      "auth-admin-fixtures-outside-seed-and-tests: src/server/uses-admin-fixtures.ts",
      "core-imports-framework-or-io: src/core/imports-react.ts",
      "core-imports-other-layer: src/core/imports-infra.ts",
      "i18n-imports-non-core: src/i18n/imports-application.ts",
      "infra-imports-outer-layer: src/infra/imports-app.ts",
      "no-circular: src/core/cycle-a.ts",
      "platform-port-outside-platform-module: src/application/uses-platform-port.ts",
      "platform-transaction-outside-its-unit-of-work: src/infra/uses-platform-transaction.ts",
      "presentation-imports-infra: src/api/imports-infra.ts",
      "raw-transaction-outside-scoped-helpers: src/infra/uses-raw-transaction.ts",
      "server-imported-outside-entry-points: src/api/imports-server.ts",
      "ui-imported-outside-app: src/api/imports-ui.ts",
      "ui-imports-outer-layer: src/ui/imports-application.ts",
    ]);
  });
});
