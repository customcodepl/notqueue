import { randomUUID } from "node:crypto";

import { type Browser, expect, type Page, test } from "@playwright/test";

import { supabaseAuthAdmin } from "@/infra/auth/admin";
import { deleteUser } from "@/infra/auth/admin-fixtures";
import {
  DEMO_OPERATOR_EMAIL,
  DEMO_STAFF_PASSWORD,
} from "@/infra/auth/demo-staff";
import { LOCAL_SECRET_KEY, LOCAL_SUPABASE_URL } from "@/infra/auth/env";
import { waitForEmail } from "@/infra/auth/mailpit";

import { staffCredentials } from "./auth-helpers";

// The operator console (F-PLATFORM-CONSOLE). Locally the seeded operator
// onboards a tenant whose admin accepts and sees only that organization
// (ROADMAP Stage 1 "Done when"); on previews the test user, who isn't an
// operator, gets 404 from the console and its API.

test.use({ locale: "pl-PL" });

const admin = { url: LOCAL_SUPABASE_URL, secretKey: LOCAL_SECRET_KEY };

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Hasło").fill(password);
  await page.getByRole("button", { name: "Zaloguj się", exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);
}

/** A page in a fresh context: nobody signed in. */
async function anonymousPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ locale: "pl-PL" });
  return context.newPage();
}

async function setStatus(page: Page, button: string, message: string) {
  await page.getByRole("tab", { name: "Ustawienia" }).click();
  await page
    .getByRole("group", { name: "Status" })
    .getByRole("button", { name: button })
    .click();
  await expect(page.getByRole("main").getByRole("status")).toHaveText(message);
}

test("the console answers 404 to someone who isn't an operator", async ({
  page,
}) => {
  const { email, password } = staffCredentials();
  await signIn(page, email, password);
  await expect(
    page.getByRole("link", { name: "Konsola operatora" }),
  ).toHaveCount(0);

  const response = await page.goto("/platform");
  expect(response?.status()).toBe(404);
  const api = await page.request.get("/api/v1/platform/organizations");
  expect(api.status()).toBe(404);
  expect((await api.json()) as { code: string }).toMatchObject({
    code: "not_found",
  });
});

test.describe("onboarding", { tag: "@local" }, () => {
  test("the operator creates a tenant whose admin accepts and sees only it", async ({
    page,
    browser,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== "desktop-chromium",
      "One email per run: the flow doesn't depend on the device.",
    );
    const id = randomUUID().slice(0, 8);
    const name = `E2E Tenant ${id}`;
    const email = `e2e-tenant-admin-${id}@demo.local`;
    const since = Date.now() - 1000;

    // The operator creates the organization, its venue and the invitation.
    await signIn(page, DEMO_OPERATOR_EMAIL, DEMO_STAFF_PASSWORD);
    await page.getByRole("link", { name: "Konsola operatora" }).click();
    await page.getByRole("link", { name: "Nowa organizacja" }).click();
    await page.getByLabel("Nazwa", { exact: true }).fill(name);
    await page.getByLabel("Nazwa lokalu").fill(`Lokal ${id}`);
    await page.getByLabel("Nazwa w linku").fill("Nie Tak");
    await expect(page.getByLabel("Strefa czasowa")).toHaveValue(
      "Europe/Warsaw",
    );
    await page.getByLabel("Adres e-mail").fill(email);
    await page.getByRole("button", { name: "Utwórz organizację" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(
      "Popraw zaznaczone pola.",
    );
    await expect(page.getByLabel("Nazwa w linku")).toHaveAttribute(
      "aria-invalid",
      "true",
    );

    await page.getByLabel("Nazwa w linku").fill(`e2e-${id}`);
    await page.getByRole("button", { name: "Utwórz organizację" }).click();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    await expect(page.getByRole("main").getByRole("status")).toHaveText(
      `Wysłano zaproszenie na adres ${email}.`,
    );
    await page.getByRole("tab", { name: /^Zaproszenia/ }).click();
    await expect(
      page.getByRole("region", { name: "Oczekujące zaproszenia" }),
    ).toContainText(email);
    const orgUrl = page.url();

    await page.goto("/platform");
    await expect(page.getByRole("row").filter({ hasText: name })).toContainText(
      "Aktywna",
    );

    // The admin accepts in a fresh context and sees only the new organization.
    const { html } = await waitForEmail(email, "Zaproszenie do", since);
    const match = html.match(/href="([^"]*\/invite#[^"]*)"/);
    if (!match?.[1]) throw new Error("No invitation link in the email");
    const link = match[1].replaceAll("&amp;", "&");

    const tenantAdmin = await anonymousPage(browser);
    try {
      await tenantAdmin.goto(link);
      await expect(
        tenantAdmin.getByText(
          `Zaproszono Cię do organizacji ${name} jako administratora.`,
        ),
      ).toBeVisible();
      await tenantAdmin.getByLabel("Hasło").fill("tenant-admin-e2e-1");
      await tenantAdmin
        .getByRole("button", { name: "Przyjmij zaproszenie" })
        .click();
      await expect(tenantAdmin).toHaveURL(/\/app$/);
      const organizations = tenantAdmin.getByRole("main");
      await expect(organizations.getByRole("heading", { level: 3 })).toHaveText(
        [name],
      );
      await expect(tenantAdmin.getByText("Rola: Administrator")).toBeVisible();
      await expect(tenantAdmin.getByText(`Lokal ${id}`)).toBeVisible();

      // Suspended, the organization is marked and its admin links are gone.
      await page.goto(orgUrl);
      await setStatus(page, "Zawieś organizację", "Zawieszono.");
      await expect(page.getByRole("group", { name: "Status" })).toContainText(
        "Zawieszona",
      );
      await tenantAdmin.reload();
      await expect(organizations.getByRole("heading", { level: 3 })).toHaveText(
        [name],
      );
      await expect(
        organizations.getByText("Zawieszona", { exact: true }),
      ).toBeVisible();
      await expect(
        tenantAdmin.getByText(
          "Ta organizacja jest zawieszona. Skontaktuj się z zespołem notqueue, aby przywrócić dostęp.",
        ),
      ).toBeVisible();
      await expect(
        tenantAdmin.getByRole("link", { name: "Zaproszenia" }),
      ).toHaveCount(0);

      // Reactivated, it works again.
      await setStatus(page, "Przywróć organizację", "Przywrócono.");
      await tenantAdmin.reload();
      await expect(organizations.getByRole("heading", { level: 3 })).toHaveText(
        [name],
      );
      await expect(
        tenantAdmin.getByRole("link", { name: "Zaproszenia" }),
      ).toBeVisible();
    } finally {
      await tenantAdmin.context().close();
      const userId = await supabaseAuthAdmin(admin).findUserIdByEmail(email);
      if (userId) await deleteUser(admin, userId);
    }
  });
});
