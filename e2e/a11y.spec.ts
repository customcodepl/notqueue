import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { THEMES } from "@/ui/theme";

import {
  openSettings,
  SCREENS,
  signInAs,
  useTheme,
  type Viewer,
  viewerTag,
} from "./screens";

// Accessibility on every screen (F-DESIGN-SYSTEM decision 10, ADR-0026): the
// WCAG 2.0, 2.1 and 2.2 A and AA rules of axe, light and dark, in every
// project. Any violation fails. axe checks what a machine can; the
// screen-reader pass stays in the demo.

test.use({ locale: "pl-PL" });

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

for (const theme of THEMES) {
  for (const viewer of Object.keys(SCREENS) as Viewer[]) {
    test(`${viewer} screens have no axe violations in ${theme}${viewerTag(viewer)}`, async ({
      page,
      context,
      baseURL,
    }) => {
      await useTheme(context, baseURL!, theme);
      await signInAs(page, viewer);

      for (const screen of SCREENS[viewer]) {
        await screen.open(page);
        // The cookie took effect, so this run really checks that theme.
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        const { violations } = await new AxeBuilder({ page })
          .withTags(WCAG_TAGS)
          .analyze();
        expect
          .soft(
            violations.map((violation) => ({
              rule: violation.id,
              impact: violation.impact,
              targets: violation.nodes.map((node) => node.target.join(" ")),
            })),
            `axe violations on "${screen.name}"`,
          )
          .toEqual([]);
      }
    });
  }
}

test("the theme switch keeps keyboard focus while the page refreshes", async ({
  page,
}) => {
  await page.goto("/login");
  await openSettings(page);
  const group = page.getByRole("group", { name: "Wygląd" });
  await group.getByRole("radio", { name: "Systemowy" }).focus();

  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");

  await expect(group.getByRole("radio", { name: "Ciemny" })).toBeChecked();
  await expect(group.getByRole("radio", { name: "Ciemny" })).toBeFocused();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});
