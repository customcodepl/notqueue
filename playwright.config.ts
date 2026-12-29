import { defineConfig, devices } from "@playwright/test";

import {
  LOCAL_PUBLISHABLE_KEY,
  LOCAL_SECRET_KEY,
  LOCAL_SUPABASE_URL,
} from "@/infra/auth/env";
import { LOCAL_API_DATABASE_URL } from "@/infra/db/env";

// Fixed port, separate from `next dev` (3000), so both can run side by side.
const PORT = 3100;
const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./e2e",
  // e2e/*.test.ts are unit tests of the E2E helpers (Vitest).
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  reporter: isCI ? [["list"], ["html", { open: "never" }]] : "list",
  // @preview tests need a deployment (playwright.preview.config.ts).
  grepInvert: /@preview/,
  // The local Supabase stack must be up (`pnpm db:start && pnpm db:migrate`).
  globalSetup: "./e2e/local-setup.ts",
  use: {
    // 127.0.0.1, as in Supabase Auth's redirect allow-list (supabase/config.toml).
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "on-first-retry",
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
    // WebKit approximates iOS Safari; real-device checks stay in the definition of done.
    { name: "mobile-webkit", use: { ...devices["iPhone 15"] } },
    { name: "tablet-webkit", use: { ...devices["iPad (gen 11)"] } },
  ],
  webServer: {
    // CI builds in a separate step, so a build failure is reported on its own.
    command: isCI
      ? `pnpm start --port ${PORT}`
      : `pnpm build && pnpm start --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    // The local stack, as the runtime role (ADR-0022). Explicit, because in
    // CI the app doesn't fall back to it.
    env: {
      DATABASE_URL: LOCAL_API_DATABASE_URL,
      SUPABASE_URL: LOCAL_SUPABASE_URL,
      SUPABASE_PUBLISHABLE_KEY: LOCAL_PUBLISHABLE_KEY,
      // Invitations create accounts with it (ADR-0038); emails go to the
      // local stack's Mailpit, the default off Vercel (ADR-0037).
      SUPABASE_SECRET_KEY: LOCAL_SECRET_KEY,
      // Lets the layout checks select the pseudo-locale (src/i18n/pseudo.ts).
      NOTQUEUE_PSEUDO_LOCALE: "1",
    },
    reuseExistingServer: !isCI,
    timeout: 180_000,
  },
});
