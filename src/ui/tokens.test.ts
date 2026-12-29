import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  adjustAccent,
  BRAND_BACKGROUNDS,
  BRAND_LABELS,
  type ThemeMode,
} from "@/core/design/accent";
import { contrastRatio } from "@/core/design/contrast";

// Every semantic token pair from DESIGN.md §3.2 against its contrast target,
// in both modes (ADR-0026): AA 4.5:1 for text, 3:1 for non-text UI, and AAA
// 7:1 for the key information on customer status screens.

const css = readFileSync(
  path.join(import.meta.dirname, "../app/globals.css"),
  "utf8",
);

/** The declarations of every rule whose selector is exactly `selector`. */
function block(selector: string): Map<string, string> {
  const declarations = new Map<string, string>();
  for (
    let start = css.indexOf(`${selector} {`);
    start >= 0;
    start = css.indexOf(`${selector} {`, start + 1)
  ) {
    const body = css.slice(
      start + selector.length + 2,
      css.indexOf("}", start),
    );
    for (const [, name = "", value = ""] of body.matchAll(
      /(--[\w-]+):\s*([^;]+);/g,
    )) {
      declarations.set(name, value.trim());
    }
  }
  if (declarations.size === 0) throw new Error(`No rule for ${selector}`);
  return declarations;
}

const palette = new Map(
  [...css.matchAll(/(--palette-[\w-]+):\s*(#[0-9a-f]{6});/g)].map(
    ([, name = "", value = ""]) => [name, value],
  ),
);

const light = block(":root");
const dark = block(':root[data-theme="dark"]');
const systemDark = block(":root:not([data-theme])");
const modes: Record<ThemeMode, Map<string, string>> = { light, dark };

function resolve(mode: ThemeMode, token: string): string {
  let value = modes[mode].get(`--nq-${token}`);
  for (let i = 0; value?.startsWith("var(") && i < 5; i++) {
    const name = value.slice(4, -1);
    value = palette.get(name) ?? modes[mode].get(name);
  }
  if (!value || !/^#[0-9a-f]{6}$/.test(value)) {
    throw new Error(`Token ${token} doesn't resolve to a color in ${mode}`);
  }
  return value;
}

type Pair = [foreground: string, backgrounds: string[], target: number];

// Text, AAA: key information on the status and called screens.
const AAA = 7;
// Text, AA.
const AA = 4.5;
// Non-text UI: input borders, focus ring, fills against the page.
const UI = 3;

const PAGES = ["bg", "surface", "subtle"];

const PAIRS: Pair[] = [
  ["fg", PAGES, AAA],
  ["fg-secondary", [...PAGES, "surface-hover"], AA],
  ["muted", PAGES, AA],
  ["border-input", PAGES, UI],
  ["primary", PAGES, UI],
  // Also the label of destructive buttons (ui/button.tsx).
  ["on-primary", ["primary", "danger"], AA],
  ["accent", PAGES, AA],
  ["brand", PAGES, UI],
  ["on-brand", ["brand"], AA],
  // A fill on the called screen, and the text of the "called" badge.
  ["called", PAGES, AAA],
  ["on-called", ["called"], AAA],
  ["waiting", PAGES, AA],
  ["no-show", PAGES, AA],
  ["served", PAGES, AAA],
  ["warning", PAGES, AAA],
  ["danger", PAGES, AAA],
  ["focus", PAGES, UI],
  // Status badges and alerts: the word on its tinted background.
  ["served", ["served-subtle"], AA],
  ["warning", ["warning-subtle"], AA],
  ["danger", ["danger-subtle"], AA],
  ["waiting", ["surface-hover"], AA],
  // Interaction states keep their labels readable while hovered or pressed.
  [
    "on-primary",
    ["primary-hover", "primary-active", "danger-hover", "danger-active"],
    AA,
  ],
  ["fg", ["surface-hover", "surface-active"], AA],
];

describe("design tokens", () => {
  it("define the same dark values for the chosen and the system theme", () => {
    expect(systemDark).toEqual(dark);
  });

  it("define every semantic token in both modes", () => {
    const tokens = [...light.keys()].filter((key) => key.startsWith("--nq-"));
    expect([...dark.keys()].filter((key) => key.startsWith("--nq-"))).toEqual(
      tokens,
    );
    for (const [foreground] of PAIRS) {
      expect(tokens).toContain(`--nq-${foreground}`);
    }
  });

  describe.each<ThemeMode>(["light", "dark"])("in %s mode", (mode) => {
    it.each(PAIRS)("%s meets its target", (foreground, backgrounds, target) => {
      for (const background of backgrounds) {
        const ratio = contrastRatio(
          resolve(mode, foreground),
          resolve(mode, background),
        );
        expect(
          ratio,
          `${foreground} on ${background}: ${ratio.toFixed(2)}:1`,
        ).toBeGreaterThanOrEqual(target);
      }
    });

    it("match the backgrounds and label the accent adjustment uses", () => {
      expect(BRAND_BACKGROUNDS[mode]).toEqual([
        resolve(mode, "bg"),
        resolve(mode, "surface"),
      ]);
      expect(BRAND_LABELS[mode]).toBe(resolve(mode, "on-brand"));
    });

    it("keep the product brand as the default accent", () => {
      const brand = resolve(mode, "brand");
      expect(adjustAccent(brand, mode)).toEqual({
        brand,
        onBrand: resolve(mode, "on-brand"),
        adjusted: false,
      });
    });
  });
});
