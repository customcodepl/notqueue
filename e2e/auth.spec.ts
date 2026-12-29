import { randomUUID } from "node:crypto";

import { expect, type Page, test } from "@playwright/test";

import { deleteUser, ensureConfirmedUser } from "@/infra/auth/admin-fixtures";
import { LOCAL_SECRET_KEY, LOCAL_SUPABASE_URL } from "@/infra/auth/env";
import { linkFrom, waitForEmail } from "@/infra/auth/mailpit";

import { staffCredentials } from "./auth-helpers";
import { openSettings } from "./screens";

// Signing in and out through the screens (F-AUTH-LOGIN). Locally against the
// seeded user on the local stack; on previews against the staging test user.

test.use({ locale: "pl-PL" });

async function signIn(page: Page, email: string, password: string) {
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Hasło").fill(password);
  await page.getByRole("button", { name: "Zaloguj się", exact: true }).click();
}

test("a signed-out visitor to /app lands on the login page", async ({
  page,
}) => {
  await page.goto("/app");

  await expect(page).toHaveURL(/\/login\?next=%2Fapp$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Zaloguj się" }),
  ).toBeVisible();
});

test("a wrong password shows the error in Polish", async ({ page }) => {
  await page.goto("/login");
  await signIn(page, staffCredentials().email, "wrong-password-1");

  await expect(page.locator("#login-error")).toHaveText(
    "Nieprawidłowy e-mail lub hasło.",
  );
  await expect(page.getByLabel("Hasło")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page).toHaveURL(/\/login$/);
});

test("signs in with a password, comes back to the page asked for, and signs out", async ({
  page,
}) => {
  const { email, password } = staffCredentials();
  await page.goto("/app");
  await signIn(page, email, password);

  await expect(page).toHaveURL(/\/app$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Twoje organizacje" }),
  ).toBeVisible();
  await expect(page.getByText(`Zalogowano jako ${email}`)).toBeVisible();

  await openSettings(page);
  await page.getByRole("button", { name: "Wyloguj" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login\?next=%2Fapp$/);
});

test(
  "signs in with an email link",
  { tag: "@local" },
  async ({ page }, testInfo) => {
    test.skip(
      testInfo.project.name !== "desktop-chromium",
      "One email per run: the link itself doesn't depend on the device.",
    );
    // A user of its own, so parallel tests never read each other's email.
    const admin = { url: LOCAL_SUPABASE_URL, secretKey: LOCAL_SECRET_KEY };
    const email = `e2e-link-${randomUUID()}@demo.local`;
    const userId = await ensureConfirmedUser(admin, email, randomUUID());
    try {
      const since = Date.now() - 1000;
      await page.goto("/login");
      await page.getByLabel("E-mail").fill(email);
      await page
        .getByRole("button", { name: "Wyślij link do logowania" })
        .click();

      await expect(page).toHaveURL(/\/login\/check-email\?kind=link$/);
      await expect(page.getByText("e•••@demo.local")).toBeVisible();

      const { html } = await waitForEmail(email, "Link do logowania", since);
      const link = linkFrom(html, "magiclink");
      expect(link.origin).toBe(new URL(page.url()).origin);
      await page.goto(link.href);

      await expect(page).toHaveURL(/\/app$/);
      await expect(page.getByText(`Zalogowano jako ${email}`)).toBeVisible();
    } finally {
      await deleteUser(admin, userId);
    }
  },
);
