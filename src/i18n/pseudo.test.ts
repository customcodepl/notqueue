import { describe, expect, it } from "vitest";

import { checkCatalogs } from "../../tools/i18n-check/check";
import en from "./messages/en.json";
import { pseudoCatalog, pseudoLocaleEnabled, pseudoMessage } from "./pseudo";

describe("pseudo-locale", () => {
  it("accents the text and keeps arguments, plurals and tags", () => {
    expect(pseudoMessage("Hi {name}")).toBe("[Ĥíí {name}]");
    expect(
      pseudoMessage("{count, plural, one {# person} other {# people}}"),
    ).toBe("[{count,plural,one{# þééŕšóóñ} other{# þééóóþľéé}}]");
    expect(pseudoMessage("Read <link>the terms</link>")).toBe(
      "[Ŕééááď <link>ťĥéé ťééŕɱš</link>]",
    );
  });

  it("makes the catalog about 40% longer", () => {
    const length = (catalog: unknown): number =>
      typeof catalog === "string"
        ? catalog.length
        : Object.values(catalog as object).reduce<number>(
            (sum, value) => sum + length(value),
            0,
          );
    const ratio = length(pseudoCatalog(en)) / length(en);
    expect(ratio).toBeGreaterThan(1.3);
    expect(ratio).toBeLessThan(1.6);
  });

  it("passes the i18n check against English", () => {
    expect(checkCatalogs({ en, "en-XA": pseudoCatalog(en) }, "en")).toEqual([]);
  });

  it("is enabled only by the flag, and never on production", () => {
    expect(pseudoLocaleEnabled({})).toBe(false);
    expect(pseudoLocaleEnabled({ NOTQUEUE_PSEUDO_LOCALE: "true" })).toBe(false);
    expect(pseudoLocaleEnabled({ NOTQUEUE_PSEUDO_LOCALE: "1" })).toBe(true);
    expect(
      pseudoLocaleEnabled({
        NOTQUEUE_PSEUDO_LOCALE: "1",
        VERCEL_ENV: "preview",
      }),
    ).toBe(true);
    expect(
      pseudoLocaleEnabled({
        NOTQUEUE_PSEUDO_LOCALE: "1",
        VERCEL_ENV: "production",
      }),
    ).toBe(false);
  });
});
