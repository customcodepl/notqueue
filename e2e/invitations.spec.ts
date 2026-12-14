import { randomUUID } from "node:crypto";

import {
  type Browser,
  expect,
  type Page,
  test,
  type TestInfo,
} from "@playwright/test";

import { supabaseAuthAdmin } from "@/infra/auth/admin";
import { deleteUser, ensureConfirmedUser } from "@/infra/auth/admin-fixtures";
import { LOCAL_SECRET_KEY, LOCAL_SUPABASE_URL } from "@/infra/auth/env";
import { waitForEmail } from "@/infra/auth/mailpit";

import { staffCredentials, staffOrganization } from "./auth-helpers";

// Invitations through the screens (F-AUTH-INVITES): the admin invites on
// /app/orgs/{orgId}/invitations, the email arrives in the local stack's
// Mailpit, and the invitee accepts on /invite. The email flows run locally
// only; inviting a current member and the link states run on previews too.

test.use({ locale: "pl-PL" });

const admin = { url: LOCAL_SUPABASE_URL, secretKey: LOCAL_SECRET_KEY };

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Hasło").fill(password);
  await page.getByRole("button", { name: "Zaloguj się", exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);
}

/** Signs the demo admin in and invites `email`; returns the link from the email. */
async function invite(page: Page, email: string): Promise<string> {
  const { email: adminEmail, password } = staffCredentials();
  const since = Date.now() - 1000;
  await signIn(page, adminEmail, password);
  await page.getByRole("link", { name: "Zaproszenia" }).click();
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: `Zaproszenia do ${staffOrganization().name}`,
    }),
  ).toBeVisible();
  await page.getByLabel("Adres e-mail").fill(email);
  await page.getByRole("button", { name: "Wyślij zaproszenie" }).click();
  await expect(page.getByRole("status")).toHaveText(
    `Wysłano zaproszenie na adres ${email}.`,
  );
  await expect(
    page.getByRole("region", { name: "Oczekujące zaproszenia" }),
  ).toContainText(email);

  const { html } = await waitForEmail(email, "Zaproszenie do", since);
  const match = html.match(/href="([^"]*\/invite#[^"]*)"/);
  if (!match?.[1]) throw new Error("No invitation link in the email");
  return match[1].replaceAll("&amp;", "&");
}

/** One email flow per run: it doesn't depend on the device. */
function desktopOnly(testInfo: TestInfo) {
  test.skip(
    testInfo.project.name !== "desktop-chromium",
    "One email per run: the flow doesn't depend on the device.",
  );
}

/** A page in a fresh context: nobody signed in. */
async function anonymousPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ locale: "pl-PL" });
  return context.newPage();
}

test.describe("with an email", { tag: "@local" }, () => {
  test("a new person sets a password and lands in the organization as staff", async ({
    page,
    browser,
  }, testInfo) => {
    desktopOnly(testInfo);
    const email = `e2e-invitee-${randomUUID()}@demo.local`;
    const link = await invite(page, email);
    expect(new URL(link).origin).toBe(new URL(page.url()).origin);

    const invitee = await anonymousPage(browser);
    try {
      await invitee.goto(link);
      await expect(
        invitee.getByText(
          `Zaproszono Cię do organizacji ${staffOrganization().name} jako pracownika.`,
        ),
      ).toBeVisible();
      await expect(
        invitee.getByRole("heading", { name: "Utwórz konto" }),
      ).toBeVisible();

      await invitee.getByLabel("Hasło").fill("short");
      await invitee
        .getByRole("button", { name: "Przyjmij zaproszenie" })
        .click();
      await expect(invitee.locator("#invite-error")).toHaveText(
        "Hasło jest za krótkie. Użyj co najmniej 10 znaków.",
      );

      await invitee.getByLabel("Hasło").fill("invitee-e2e-1");
      await invitee
        .getByRole("button", { name: "Przyjmij zaproszenie" })
        .click();
      await expect(invitee).toHaveURL(/\/app$/);
      await expect(
        invitee.getByRole("heading", {
          level: 1,
          name: `Zalogowano jako ${email}`,
        }),
      ).toBeVisible();
      await expect(invitee.getByText("Rola: Personel")).toBeVisible();

      // The link works once.
      await invitee.goto(link);
      await expect(invitee.getByRole("main").getByRole("alert")).toHaveText(
        "To zaproszenie zostało już użyte albo wycofane.",
      );
    } finally {
      await invitee.context().close();
      const userId = await supabaseAuthAdmin(admin).findUserIdByEmail(email);
      if (userId) await deleteUser(admin, userId);
    }
  });

  test("an existing account signs in on the page to accept", async ({
    page,
    browser,
  }, testInfo) => {
    desktopOnly(testInfo);
    const email = `e2e-existing-${randomUUID()}@demo.local`;
    const userId = await ensureConfirmedUser(admin, email, "existing-e2e-1");
    const invitee = await anonymousPage(browser);
    try {
      const link = await invite(page, email);
      await invitee.goto(link);
      await expect(
        invitee.getByRole("heading", { name: "Zaloguj się, aby przyjąć" }),
      ).toBeVisible();
      await invitee.getByLabel("Hasło").fill("existing-e2e-1");
      await invitee
        .getByRole("button", { name: "Przyjmij zaproszenie" })
        .click();
      await expect(invitee).toHaveURL(/\/app$/);
      await expect(invitee.getByText("Rola: Personel")).toBeVisible();
    } finally {
      await invitee.context().close();
      await deleteUser(admin, userId);
    }
  });

  test("a revoked invitation's link no longer works", async ({
    page,
    browser,
  }, testInfo) => {
    desktopOnly(testInfo);
    const email = `e2e-revoked-${randomUUID()}@demo.local`;
    const link = await invite(page, email);
    const item = page
      .getByRole("region", { name: "Oczekujące zaproszenia" })
      .getByRole("listitem")
      .filter({ hasText: email });
    // Each row's buttons name the address (F-AUTH-INVITES, deviation).
    await expect(
      item.getByRole("button", {
        name: `Wyślij ponownie zaproszenie do ${email}`,
      }),
    ).toBeVisible();
    await item
      .getByRole("button", { name: `Wycofaj zaproszenie dla ${email}` })
      .click();
    await expect(page.getByRole("status")).toHaveText(
      `Wycofano zaproszenie dla ${email}.`,
    );
    await expect(item).toHaveCount(0);

    const invitee = await anonymousPage(browser);
    try {
      await invitee.goto(link);
      await expect(invitee.getByRole("main").getByRole("alert")).toHaveText(
        "To zaproszenie zostało już użyte albo wycofane.",
      );
    } finally {
      await invitee.context().close();
    }
  });
});

// Inviting a current member stops after the account lookup, which runs with
// the Supabase secret key (ADR-0038), so previews check that key without
// sending an email or writing a row. A wrong key answers `auth_unavailable`.
test("inviting a current member says so", async ({ page }) => {
  const { email, password } = staffCredentials();
  await signIn(page, email, password);
  await page.goto(`/app/orgs/${staffOrganization().id}/invitations`);
  await page.getByLabel("Adres e-mail").fill(email);
  await page.getByRole("button", { name: "Wyślij zaproszenie" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Ta osoba należy już do organizacji.",
  );
});

test("an unknown invitation link says so", async ({ page }) => {
  await page.goto(
    `/invite#o=00000000-0000-4000-8000-000000000000&t=${"A".repeat(43)}`,
  );
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Ten link z zaproszeniem jest nieprawidłowy. Poproś o nowe zaproszenie.",
  );
  await expect(
    page.getByRole("link", { name: "Przejdź do notqueue" }),
  ).toBeVisible();
});

test("the page without a link asks for the one from the email", async ({
  page,
}) => {
  await page.goto("/invite");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Ta strona potrzebuje linku z e-maila z zaproszeniem. Otwórz link z e-maila jeszcze raz.",
  );
});
