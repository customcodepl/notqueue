import { gzipSync } from "node:zlib";

import { devices, expect, type Page, test } from "@playwright/test";

import { openSettings } from "./screens";

// The performance budgets (ADR-0043, DESIGN.md §1) on the production build:
// a mid-range phone in Chromium, on a slow 4G network with the CPU slowed
// down 4×. Every public page must stay within each budget. A feature that
// adds a public page adds it to PAGES.

/** The "good" Core Web Vitals thresholds and the public-page JS budget. */
const BUDGET = {
  lcpMs: 2_500,
  cls: 0.1,
  interactionMs: 200,
  scriptGzipBytes: 250_000,
};

/** Lighthouse's slow 4G: 150 ms round trip, 1.6 Mbit/s down, 750 kbit/s up. */
const SLOW_4G = {
  offline: false,
  latency: 150,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
};
const CPU_SLOWDOWN = 4;

type PublicPage = {
  path: string;
  /** The page's main interaction, for the INP proxy. */
  interact: (page: Page) => Promise<void>;
};

const chooseDarkTheme = async (page: Page) => {
  await openSettings(page);
  await page.getByText("Ciemny", { exact: true }).click();
};

const PAGES: PublicPage[] = [
  { path: "/", interact: chooseDarkTheme },
  {
    path: "/login",
    interact: (page) =>
      page.getByLabel("E-mail").pressSequentially("staff@example.com"),
  },
  { path: "/invite", interact: chooseDarkTheme },
];

/** Starts collecting LCP, layout shifts and event durations, before load. */
const OBSERVE = () => {
  const metrics = { lcp: 0, cls: 0, longestEvent: 0 };
  (window as unknown as { nqMetrics: typeof metrics }).nqMetrics = metrics;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) metrics.lcp = entry.startTime;
  }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as (PerformanceEntry & {
      value: number;
      hadRecentInput: boolean;
    })[]) {
      if (!entry.hadRecentInput) metrics.cls += entry.value;
    }
  }).observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      metrics.longestEvent = Math.max(metrics.longestEvent, entry.duration);
    }
  }).observe({
    type: "event",
    buffered: true,
    // Event Timing's lowest threshold; missing from the DOM typings.
    durationThreshold: 16,
  } as PerformanceObserverInit);
};

test.use({ ...devices["Pixel 7"], locale: "pl-PL" });

for (const { path, interact } of PAGES) {
  test(`${path} stays within the performance budgets @local`, async ({
    page,
    context,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== "desktop-chromium",
      "Throttling goes through the Chrome DevTools Protocol.",
    );
    // Once without throttling, so the measured load doesn't include the
    // server rendering the route for the first time.
    await page.goto(path);

    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    await cdp.send("Network.emulateNetworkConditions", SLOW_4G);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU_SLOWDOWN });

    const scripts: Promise<number>[] = [];
    page.on("response", (response) => {
      if (response.request().resourceType() === "script") {
        scripts.push(response.body().then((body) => gzipSync(body).length));
      }
    });
    await page.addInitScript(OBSERVE);
    await page.goto(path, { waitUntil: "networkidle" });
    await interact(page);
    // Event Timing reports an interaction once its next frame has painted.
    await page.waitForTimeout(500);

    const metrics = await page.evaluate(
      () =>
        (
          window as unknown as {
            nqMetrics: { lcp: number; cls: number; longestEvent: number };
          }
        ).nqMetrics,
    );
    const scriptGzipBytes = (await Promise.all(scripts)).reduce(
      (sum, size) => sum + size,
      0,
    );
    const measured = { ...metrics, scriptGzipBytes };
    testInfo.annotations.push({
      type: "measured",
      description: JSON.stringify(measured),
    });
    console.log(`${path} ${JSON.stringify(measured)}`);

    expect
      .soft(measured.scriptGzipBytes, "JS, gzip")
      .toBeLessThanOrEqual(BUDGET.scriptGzipBytes);
    expect.soft(measured.lcp, "LCP").toBeGreaterThan(0);
    expect.soft(measured.lcp, "LCP").toBeLessThanOrEqual(BUDGET.lcpMs);
    expect.soft(measured.cls, "CLS").toBeLessThanOrEqual(BUDGET.cls);
    expect
      .soft(measured.longestEvent, "longest interaction")
      .toBeLessThanOrEqual(BUDGET.interactionMs);
  });
}
