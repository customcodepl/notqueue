import { describe, expect, it } from "vitest";

import {
  adjustAccent,
  BRAND_BACKGROUNDS,
  MIN_BACKGROUND_CONTRAST,
  MIN_LABEL_CONTRAST,
  type ThemeMode,
} from "./accent";
import {
  contrastRatio,
  fromOklch,
  InvalidColorError,
  isHexColor,
  parseHex,
  relativeLuminance,
  toHex,
  toOklch,
} from "./contrast";

describe("contrast", () => {
  it("parses short and long hex, in any case", () => {
    expect(parseHex("#fff")).toEqual({ r: 1, g: 1, b: 1 });
    expect(toHex(parseHex("#C2410C"))).toBe("#c2410c");
    expect(isHexColor("#abc")).toBe(true);
  });

  it.each(["", "fff", "#ff", "#ggg", "#12345", "#1234567", "red"])(
    "refuses %j",
    (value) => {
      expect(isHexColor(value)).toBe(false);
      expect(() => parseHex(value)).toThrow(InvalidColorError);
    },
  );

  it("matches WCAG luminance and ratios", () => {
    expect(relativeLuminance(parseHex("#000000"))).toBe(0);
    expect(relativeLuminance(parseHex("#ffffff"))).toBe(1);
    expect(contrastRatio("#000000", "#ffffff")).toBe(21);
    expect(contrastRatio("#ffffff", "#ffffff")).toBe(1);
    // Well-known pairs: #767676 is the lightest grey with 4.5:1 on white.
    expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
    expect(contrastRatio("#ffffff", "#767676")).toBeCloseTo(4.54, 2);
  });

  it("matches the ratios DESIGN.md §3.2 states", () => {
    expect(contrastRatio("#c2410c", "#ffffff")).toBeCloseTo(5.2, 1);
    expect(contrastRatio("#1e3a8a", "#ffffff")).toBeGreaterThanOrEqual(9.7);
    expect(contrastRatio("#57534e", "#fffbf5")).toBeCloseTo(7.4, 1);
  });

  it("round-trips colors through OKLCH", () => {
    for (const hex of ["#000000", "#ffffff", "#c2410c", "#1e3a8a", "#f59e0b"]) {
      expect(toHex(fromOklch(toOklch(parseHex(hex))))).toBe(hex);
    }
  });

  it("maps a color out of the sRGB gamut by reducing chroma", () => {
    const color = fromOklch({ l: 0.7, c: 0.4, h: 140 });
    for (const channel of [color.r, color.g, color.b]) {
      expect(channel).toBeGreaterThanOrEqual(0);
      expect(channel).toBeLessThanOrEqual(1);
    }
    expect(toOklch(color).l).toBeCloseTo(0.7, 2);
  });
});

function hueDistance(a: string, b: string): number {
  const diff = Math.abs(toOklch(parseHex(a)).h - toOklch(parseHex(b)).h);
  return Math.min(diff, 360 - diff);
}

function expectTargetsMet(brand: string, onBrand: string, mode: ThemeMode) {
  expect(contrastRatio(brand, onBrand)).toBeGreaterThanOrEqual(
    MIN_LABEL_CONTRAST,
  );
  for (const background of BRAND_BACKGROUNDS[mode]) {
    expect(contrastRatio(brand, background)).toBeGreaterThanOrEqual(
      MIN_BACKGROUND_CONTRAST,
    );
  }
}

describe("adjustAccent", () => {
  it("keeps the product colors (DESIGN.md §3.2 brand defaults)", () => {
    expect(adjustAccent("#C2410C", "light")).toEqual({
      brand: "#c2410c",
      onBrand: "#ffffff",
      adjusted: false,
    });
    expect(adjustAccent("#FDBA74", "dark")).toEqual({
      brand: "#fdba74",
      onBrand: "#1c1917",
      adjusted: false,
    });
  });

  it("darkens the mockup's amber in light mode and keeps it in dark", () => {
    // F-DESIGN-MOCKUPS: #F59E0B fails on the cream page; the mockup used
    // #B45309 (5.0:1 with white). Dark mode keeps it, with dark text (8.1:1).
    const light = adjustAccent("#F59E0B", "light");
    expect(light.adjusted).toBe(true);
    expect(light.onBrand).toBe("#ffffff");
    expectTargetsMet(light.brand, light.onBrand, "light");
    expect(hueDistance(light.brand, "#f59e0b")).toBeLessThan(5);
    // The smallest step that passes: not much darker than needed.
    expect(contrastRatio(light.brand, "#ffffff")).toBeLessThan(5);

    expect(adjustAccent("#F59E0B", "dark")).toEqual({
      brand: "#f59e0b",
      onBrand: "#1c1917",
      adjusted: false,
    });
  });

  it("lightens a dark accent in dark mode", () => {
    const dark = adjustAccent("#1E3A8A", "dark");
    expect(dark.adjusted).toBe(true);
    expectTargetsMet(dark.brand, dark.onBrand, "dark");
    expect(hueDistance(dark.brand, "#1e3a8a")).toBeLessThan(5);
    expect(adjustAccent("#1E3A8A", "light").adjusted).toBe(false);
  });

  it.each<[string, ThemeMode]>([
    ["#ffffff", "light"],
    ["#000000", "dark"],
    ["#ffff00", "light"],
    ["#00ff00", "light"],
    ["#ff00ff", "dark"],
    ["#808080", "light"],
    ["#808080", "dark"],
    ["#0000ff", "dark"],
    ["#fffbf5", "light"],
    ["#1c1917", "dark"],
  ])("meets the targets for %s in %s mode", (accent, mode) => {
    const { brand, onBrand } = adjustAccent(accent, mode);
    expect(brand).toMatch(/^#[0-9a-f]{6}$/);
    expectTargetsMet(brand, onBrand, mode);
  });

  it("keeps the hue of saturated accents", () => {
    for (const accent of ["#ffff00", "#00ff00", "#ff6600", "#00ffff"]) {
      const { brand } = adjustAccent(accent, "light");
      expect(hueDistance(brand, accent)).toBeLessThan(10);
    }
  });

  it("refuses an accent that isn't a hex color", () => {
    expect(() => adjustAccent("orange", "light")).toThrow(InvalidColorError);
  });
});
