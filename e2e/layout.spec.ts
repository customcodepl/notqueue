import { expect, type Page, test } from "@playwright/test";

import {
  SCREENS,
  signInAs,
  usePseudoLocale,
  type Viewer,
  viewerTag,
} from "./screens";

// Layout on every screen (F-DESIGN-SYSTEM decision 10, DESIGN.md §7): on a
// 320 px and a 390 px phone and on the tablet, in Polish and in the
// pseudo-locale, the page must not scroll sideways and no text may be cut
// off. A table scrolls inside its own container, which is allowed. The
// pseudo-locale needs the server flag, so those runs are @local.

test.use({ locale: "pl-PL" });

/** Phone widths checked in the mobile project; the tablet keeps its own. */
const PHONE_WIDTHS = [320, 390];

type Problems = { pageOverflow: number; clipped: string[] };

/** Measures horizontal page overflow and elements whose text is cut off. */
function layoutProblems(page: Page): Promise<Problems> {
  return page.evaluate(() => {
    const root = document.documentElement;
    const clipped: string[] = [];
    for (const element of document.body.querySelectorAll<HTMLElement>("*")) {
      const style = getComputedStyle(element);
      // Visually hidden text (sr-only, the skip link) is clipped on purpose.
      if (style.clipPath !== "none" || style.clip !== "auto") continue;
      const clipsX = style.overflowX === "hidden" || style.overflowX === "clip";
      const clipsY = style.overflowY === "hidden" || style.overflowY === "clip";
      const cutX = clipsX && element.scrollWidth > element.clientWidth + 1;
      const cutY = clipsY && element.scrollHeight > element.clientHeight + 1;
      if (cutX || cutY) {
        const text = (element.textContent ?? "").trim().slice(0, 40);
        clipped.push(`${element.tagName.toLowerCase()} "${text}"`);
      }
    }
    return {
      pageOverflow: Math.max(0, root.scrollWidth - root.clientWidth),
      clipped,
    };
  });
}

const LOCALES = [
  { name: "Polish", pseudo: false },
  { name: "the pseudo-locale", pseudo: true },
];

for (const locale of LOCALES) {
  for (const viewer of Object.keys(SCREENS) as Viewer[]) {
    const tag = locale.pseudo ? " @local" : viewerTag(viewer);
    test(`${viewer} screens fit in ${locale.name}${tag}`, async ({
      page,
      context,
      baseURL,
    }, testInfo) => {
      const project = testInfo.project.name;
      test.skip(
        project === "desktop-chromium",
        "phones and the tablet are the narrow cases",
      );
      // Sign in before switching the language: the helpers use Polish labels.
      await signInAs(page, viewer);
      if (locale.pseudo) await usePseudoLocale(context, baseURL!);

      const widths =
        project === "mobile-webkit"
          ? PHONE_WIDTHS
          : [page.viewportSize()!.width];
      const height = page.viewportSize()!.height;
      for (const width of widths) {
        await page.setViewportSize({ width, height });
        for (const screen of SCREENS[viewer]) {
          if (locale.pseudo && screen.polishOnly) continue;
          await screen.open(page);
          // The pseudo-locale really is served (it brackets every message);
          // without its server flag the run would check Polish again. The
          // shell's skip link is a message on every screen.
          const skipLink = page.locator('a[href="#main"]');
          if (locale.pseudo) await expect(skipLink).toHaveText(/^\[.*\]$/);
          const problems = await layoutProblems(page);
          expect
            .soft(problems, `layout of "${screen.name}" at ${width} px`)
            .toEqual({ pageOverflow: 0, clipped: [] });
        }
      }
    });
  }
}
