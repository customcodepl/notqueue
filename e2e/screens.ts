import { type BrowserContext, expect, type Page } from "@playwright/test";

import {
  DEMO_OPERATOR_EMAIL,
  DEMO_STAFF_PASSWORD,
} from "@/infra/auth/demo-staff";
import { DEMO_ORG_ID } from "@/infra/db/demo-tenant";
import { PSEUDO_LOCALE_COOKIE } from "@/i18n/pseudo";
import { THEME_COOKIE, type Theme } from "@/ui/theme";

import { staffCredentials, staffOrganization } from "./auth-helpers";

// Every Stage 1 screen, for the accessibility and layout checks
// (F-DESIGN-SYSTEM decision 10). A screen added in a later feature is added
// here, so both checks cover it.

/** Who sees a screen: nobody signed in, the staff test user, or the operator. */
export type Viewer = "anonymous" | "staff" | "operator";

export type Screen = {
  name: string;
  /** Opens the screen and waits until it has rendered. */
  open: (page: Page) => Promise<void>;
  /** It is reached through Polish labels, so the pseudo-locale skips it. */
  polishOnly?: boolean;
};

async function visit(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

export const SCREENS: Record<Viewer, Screen[]> = {
  anonymous: [
    { name: "home", open: (page) => visit(page, "/") },
    { name: "login", open: (page) => visit(page, "/login") },
    {
      name: "login with an error",
      polishOnly: true,
      open: async (page) => {
        await visit(page, "/login");
        await fillSignIn(page, staffCredentials().email, "wrong-password-1");
        await expect(page.locator("#login-error")).not.toBeEmpty();
      },
    },
    {
      name: "check email",
      open: (page) => visit(page, "/login/check-email?kind=link"),
    },
    { name: "invite without a link", open: (page) => visit(page, "/invite") },
    {
      name: "settings menu",
      open: async (page) => {
        await visit(page, "/");
        await openSettings(page);
      },
    },
  ],
  staff: [
    { name: "account", open: (page) => visit(page, "/app") },
    { name: "password", open: (page) => visit(page, "/account/password") },
    {
      name: "invitations",
      open: (page) =>
        visit(page, `/app/orgs/${staffOrganization().id}/invitations`),
    },
  ],
  operator: [
    { name: "console", open: (page) => visit(page, "/platform") },
    {
      name: "new organization",
      open: (page) => visit(page, "/platform/orgs/new"),
    },
    {
      name: "organization",
      open: (page) => visit(page, `/platform/orgs/${DEMO_ORG_ID}`),
    },
  ],
};

/** The operator exists only in the local seed, so its screens run @local. */
export function viewerTag(viewer: Viewer): string {
  return viewer === "operator" ? " @local" : "";
}

async function fillSignIn(page: Page, email: string, password: string) {
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Hasło").fill(password);
  await page.getByRole("button", { name: "Zaloguj się", exact: true }).click();
}

/**
 * Opens the settings menu (language, theme, navigation, sign out) by its
 * trigger, so it works in every locale, and waits for the dialog.
 */
export async function openSettings(page: Page): Promise<void> {
  await page.locator('button[aria-haspopup="dialog"]').click();
  await expect(page.getByRole("dialog")).toBeVisible();
}

/** Signs `viewer` in through the login screen; nothing for "anonymous". */
export async function signInAs(page: Page, viewer: Viewer): Promise<void> {
  if (viewer === "anonymous") return;
  const { email, password } =
    viewer === "operator"
      ? { email: DEMO_OPERATOR_EMAIL, password: DEMO_STAFF_PASSWORD }
      : staffCredentials();
  await page.goto("/login");
  await fillSignIn(page, email, password);
  await expect(page).toHaveURL(/\/app$/);
}

/** Sets the theme cookie, as the theme switch does. */
export async function useTheme(
  context: BrowserContext,
  baseURL: string,
  theme: Theme,
): Promise<void> {
  await context.addCookies([
    { name: THEME_COOKIE, value: theme, url: baseURL },
  ]);
}

/** Selects the pseudo-locale; the server serves it only with its flag set. */
export async function usePseudoLocale(
  context: BrowserContext,
  baseURL: string,
): Promise<void> {
  await context.addCookies([
    { name: PSEUDO_LOCALE_COOKIE, value: "1", url: baseURL },
  ]);
}
