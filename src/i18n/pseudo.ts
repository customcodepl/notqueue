import {
  type MessageFormatElement,
  parse,
  TYPE,
} from "@formatjs/icu-messageformat-parser";
import { printAST } from "@formatjs/icu-messageformat-parser/printer.js";

/**
 * The pseudo-locale for layout checks (DESIGN.md §7, F-DESIGN-SYSTEM
 * decision 9): English with accented letters and about 40% longer, in
 * brackets so clipped text shows. ICU arguments, plurals and tags are kept.
 * It is not a `Locale`: a server flag turns it on for Playwright, and
 * production never does.
 */

/** Selects the pseudo-locale when the flag allows it. */
export const PSEUDO_LOCALE_COOKIE = "NOTQUEUE_PSEUDO_LOCALE";

/**
 * Whether this deployment serves the pseudo-locale: only with
 * `NOTQUEUE_PSEUDO_LOCALE=1`, and never on production.
 */
export function pseudoLocaleEnabled(env: {
  NOTQUEUE_PSEUDO_LOCALE?: string;
  VERCEL_ENV?: string;
}): boolean {
  return env.NOTQUEUE_PSEUDO_LOCALE === "1" && env.VERCEL_ENV !== "production";
}

const ACCENTED: Record<string, string> = {
  a: "á",
  b: "ƀ",
  c: "ç",
  d: "ď",
  e: "é",
  f: "ƒ",
  g: "ĝ",
  h: "ĥ",
  i: "í",
  j: "ĵ",
  k: "ķ",
  l: "ľ",
  m: "ɱ",
  n: "ñ",
  o: "ó",
  p: "þ",
  q: "ʠ",
  r: "ŕ",
  s: "š",
  t: "ť",
  u: "ú",
  v: "ṽ",
  w: "ŵ",
  x: "ẋ",
  y: "ý",
  z: "ž",
  A: "Á",
  B: "Ɓ",
  C: "Ç",
  D: "Ď",
  E: "É",
  F: "Ƒ",
  G: "Ĝ",
  H: "Ĥ",
  I: "Í",
  J: "Ĵ",
  K: "Ķ",
  L: "Ľ",
  M: "Ṁ",
  N: "Ñ",
  O: "Ó",
  P: "Þ",
  Q: "Ǫ",
  R: "Ŕ",
  S: "Š",
  T: "Ť",
  U: "Ú",
  V: "Ṽ",
  W: "Ŵ",
  X: "Ẋ",
  Y: "Ý",
  Z: "Ž",
};

const VOWELS = /[aeiouyAEIOUY]/;

/** Accents every letter and doubles the vowels: about 40% longer. */
function pseudoText(text: string): string {
  let out = "";
  for (const char of text) {
    const accented = ACCENTED[char] ?? char;
    out += VOWELS.test(char) ? accented + accented : accented;
  }
  return out;
}

function pseudoElements(elements: MessageFormatElement[]): void {
  for (const element of elements) {
    if (element.type === TYPE.literal) {
      element.value = pseudoText(element.value);
    } else if (element.type === TYPE.tag) {
      pseudoElements(element.children);
    } else if (element.type === TYPE.plural || element.type === TYPE.select) {
      for (const option of Object.values(element.options)) {
        pseudoElements(option.value);
      }
    }
  }
}

/** One ICU message in the pseudo-locale. */
export function pseudoMessage(message: string): string {
  const elements = parse(message);
  pseudoElements(elements);
  return `[${printAST(elements)}]`;
}

/** A whole catalog (nested by namespace) in the pseudo-locale. */
export function pseudoCatalog<T>(catalog: T): T {
  if (typeof catalog === "string") return pseudoMessage(catalog) as T;
  if (typeof catalog === "object" && catalog !== null) {
    return Object.fromEntries(
      Object.entries(catalog).map(([key, value]) => [
        key,
        pseudoCatalog(value),
      ]),
    ) as T;
  }
  return catalog;
}
