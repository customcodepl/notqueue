import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { adjustAccent } from "@/core/design/accent";

import { BrandScope as Scope } from "./brand-scope";

// createElement takes children as an argument; the props type asks for them.
const BrandScope = Scope as React.FC<{
  accent: string | undefined;
  children?: React.ReactNode;
}>;

const child = createElement("p", null, "Hi");

describe("BrandScope", () => {
  it("leaves the product brand without an accent", () => {
    expect(
      renderToStaticMarkup(
        createElement(BrandScope, { accent: undefined }, child),
      ),
    ).toBe("<p>Hi</p>");
  });

  it("sets the adjusted accent for each mode", () => {
    const html = renderToStaticMarkup(
      createElement(BrandScope, { accent: "#F59E0B" }, child),
    );
    const light = adjustAccent("#F59E0B", "light");
    expect(html).toContain("data-brand-scope");
    expect(html).toContain(`--brand-light:${light.brand}`);
    expect(html).toContain(`--on-brand-light:${light.onBrand}`);
    expect(html).toContain("--brand-dark:#f59e0b");
    expect(html).toContain("--on-brand-dark:#1c1917");
    expect(html).toContain("<p>Hi</p>");
  });
});
