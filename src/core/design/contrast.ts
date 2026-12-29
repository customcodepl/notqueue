/**
 * Colors as WCAG 2 sees them: sRGB hex in, relative luminance and contrast
 * ratio out, plus OKLCH, the space the accent adjustment steps through
 * (ADR-0023, F-DESIGN-SYSTEM decision 8).
 */

/** sRGB channels, each 0–1. */
export type Rgb = { r: number; g: number; b: number };

/** OKLCH: lightness 0–1, chroma ≥ 0, hue in degrees 0–360. */
export type Oklch = { l: number; c: number; h: number };

export class InvalidColorError extends Error {
  constructor() {
    super("Expected a color as #rgb or #rrggbb.");
    this.name = "InvalidColorError";
  }
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

export function isHexColor(value: string): boolean {
  return HEX.test(value);
}

export function parseHex(hex: string): Rgb {
  if (!HEX.test(hex)) throw new InvalidColorError();
  const digits =
    hex.length === 4
      ? [...hex.slice(1)].map((digit) => digit + digit)
      : [hex.slice(1, 3), hex.slice(3, 5), hex.slice(5, 7)];
  const [r, g, b] = digits.map((pair) => parseInt(pair, 16) / 255) as [
    number,
    number,
    number,
  ];
  return { r, g, b };
}

/** `#rrggbb`, lowercase; channels are clamped to 0–1 and rounded. */
export function toHex({ r, g, b }: Rgb): string {
  const channel = (value: number) =>
    Math.round(Math.min(1, Math.max(0, value)) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

function toLinear(channel: number): number {
  return channel <= 0.04045
    ? channel / 12.92
    : ((channel + 0.055) / 1.055) ** 2.4;
}

function fromLinear(channel: number): number {
  return channel <= 0.0031308
    ? channel * 12.92
    : 1.055 * channel ** (1 / 2.4) - 0.055;
}

/** WCAG 2 relative luminance, 0 (black) to 1 (white). */
export function relativeLuminance(color: Rgb): number {
  return (
    0.2126 * toLinear(color.r) +
    0.7152 * toLinear(color.g) +
    0.0722 * toLinear(color.b)
  );
}

/** WCAG 2 contrast ratio, 1 to 21, in either order. */
export function contrastRatio(a: Rgb | string, b: Rgb | string): number {
  const la = relativeLuminance(typeof a === "string" ? parseHex(a) : a);
  const lb = relativeLuminance(typeof b === "string" ? parseHex(b) : b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// OKLab matrices from Björn Ottosson's reference implementation.
export function toOklch(color: Rgb): Oklch {
  const r = toLinear(color.r);
  const g = toLinear(color.g);
  const b = toLinear(color.b);

  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

  const hue = (Math.atan2(B, A) * 180) / Math.PI;
  return { l: L, c: Math.hypot(A, B), h: hue < 0 ? hue + 360 : hue };
}

/** The sRGB color, unclamped: channels outside 0–1 mean out of gamut. */
function oklchToRgbUnclamped({ l: L, c, h }: Oklch): Rgb {
  const A = c * Math.cos((h * Math.PI) / 180);
  const B = c * Math.sin((h * Math.PI) / 180);

  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;

  return {
    r: fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  };
}

const GAMUT_EPSILON = 1e-6;

function inGamut({ r, g, b }: Rgb): boolean {
  return [r, g, b].every(
    (channel) => channel >= -GAMUT_EPSILON && channel <= 1 + GAMUT_EPSILON,
  );
}

/**
 * The sRGB color for an OKLCH value. Out of gamut, chroma is reduced until it
 * fits, so lightness and hue are kept (CSS Color 4 gamut mapping, simplified).
 */
export function fromOklch(color: Oklch): Rgb {
  const exact = oklchToRgbUnclamped(color);
  if (inGamut(exact)) return clampRgb(exact);

  let low = 0;
  let high = color.c;
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    if (inGamut(oklchToRgbUnclamped({ ...color, c: mid }))) low = mid;
    else high = mid;
  }
  return clampRgb(oklchToRgbUnclamped({ ...color, c: low }));
}

function clampRgb({ r, g, b }: Rgb): Rgb {
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  return { r: clamp(r), g: clamp(g), b: clamp(b) };
}
