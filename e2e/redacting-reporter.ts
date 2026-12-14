import type {
  FullResult,
  Reporter,
  Suite,
  TestCase,
  TestError,
  TestResult,
} from "@playwright/test/reporter";

import { redact } from "./redact";

const MARK: Record<TestResult["status"], string> = {
  passed: "✓",
  failed: "✘",
  timedOut: "✘",
  skipped: "-",
  interrupted: "✘",
};

function write(text: string) {
  process.stdout.write(redact(text));
}

function formatError(error: TestError): string {
  const location = error.location
    ? `\n    at ${error.location.file}:${error.location.line}`
    : "";
  return `${error.message ?? error.value ?? "Unknown error"}${location}`
    .split("\n")
    .map((line) => `    ${line}`)
    .join("\n");
}

/**
 * The only reporter on deployments (playwright.preview.config.ts): a list
 * of results whose every line goes through `redact`, so no cookie or bypass
 * header reaches the job log.
 */
export default class RedactingReporter implements Reporter {
  private suite: Suite | undefined;

  printsToStdio() {
    return true;
  }

  onBegin(_config: unknown, suite: Suite) {
    this.suite = suite;
    write(`Running ${suite.allTests().length} tests\n`);
  }

  onStdOut(chunk: string | Buffer) {
    write(chunk.toString());
  }

  onStdErr(chunk: string | Buffer) {
    write(chunk.toString());
  }

  onTestEnd(test: TestCase, result: TestResult) {
    const retry = result.retry ? ` (retry #${result.retry})` : "";
    write(
      `${MARK[result.status]} ${test.titlePath().filter(Boolean).join(" › ")}${retry} ${result.duration}ms\n`,
    );
    for (const error of result.errors) write(`${formatError(error)}\n`);
  }

  onError(error: TestError) {
    write(`Error:\n${formatError(error)}\n`);
  }

  onEnd(result: FullResult) {
    const counts = new Map<string, number>();
    for (const test of this.suite?.allTests() ?? []) {
      const outcome = test.outcome();
      counts.set(outcome, (counts.get(outcome) ?? 0) + 1);
    }
    const summary = [...counts].map(([k, n]) => `${n} ${k}`).join(", ");
    write(`\n${summary || "no tests"}; ${result.status}\n`);
  }
}
