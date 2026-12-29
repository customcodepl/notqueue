import { describe, expect, it } from "vitest";

import { cn } from "./cn";

describe("cn", () => {
  it("keeps a text size and a text color together", () => {
    expect(cn("text-h1", "text-fg")).toBe("text-h1 text-fg");
    expect(cn("text-body-strong text-on-primary")).toBe(
      "text-body-strong text-on-primary",
    );
  });

  it("lets a later class of the same group win", () => {
    expect(cn("text-h1", "text-body")).toBe("text-body");
    expect(cn("bg-surface", "bg-primary")).toBe("bg-primary");
    expect(cn("border-border", "border-border-input")).toBe(
      "border-border-input",
    );
    expect(cn("min-h-touch", "min-h-touch-staff")).toBe("min-h-touch-staff");
  });

  it("drops falsy values", () => {
    expect(cn("p-4", false, undefined, null, "gap-2")).toBe("p-4 gap-2");
  });
});
