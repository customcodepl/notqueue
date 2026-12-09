import { expect, type Page, test } from "@playwright/test";

import {
  staffCredentials,
  staffOrganization,
  venueStaffCredentials,
} from "./auth-helpers";

// The signed-in landing page lists the user's organizations, role and the
// venues in their scope (F-AUTH-RBAC). Locally against the seeded demo
// tenant; on previews against the staging test user's "E2E Org".

test.use({ locale: "pl-PL" });

async function signInAt(page: Page, email: string, password: string) {
  await page.goto("/app");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Hasło").fill(password);
  await page.getByRole("button", { name: "Zaloguj się", exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);
}

function organization(page: Page, name: string) {
  return page
    .getByRole("region", { name: "Twoje organizacje" })
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3, name }) });
}

test("an admin sees their organization with every venue", async ({ page }) => {
  const { email, password } = staffCredentials();
  const expected = staffOrganization();
  await signInAt(page, email, password);

  const org = organization(page, expected.name);
  await expect(org).toHaveCount(1);
  await expect(org.getByText("Rola: Administrator")).toBeVisible();
  await expect(org.getByRole("list").getByRole("listitem")).toHaveText(
    expected.venues,
  );
});

test(
  "a staff member sees only the venue in their scope",
  { tag: "@local" },
  async ({ page }) => {
    const { email, password } = venueStaffCredentials();
    await signInAt(page, email, password);

    const org = organization(page, "Demo Bistro sp. z o.o.");
    await expect(org.getByText("Rola: Personel")).toBeVisible();
    await expect(org.getByRole("list").getByRole("listitem")).toHaveText([
      "Demo Bistro",
    ]);
  },
);
