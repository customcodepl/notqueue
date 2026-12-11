import { describe, expect, it } from "vitest";

import { fieldErrorsOf, hasFieldErrors } from "./field-errors";

describe("fieldErrorsOf", () => {
  it("keys the known problems of body fields by their path", () => {
    const errors = fieldErrorsOf({
      ok: false,
      status: 400,
      code: "validation_failed",
      errors: [
        { path: "body.venue.slug", code: "invalid_slug" },
        { path: "body.admin.email", code: "invalid_email" },
        { path: "body.name", code: "something_new" },
        { path: "query.page", code: "blank" },
      ],
    });
    expect(errors).toEqual({
      "venue.slug": "invalid_slug",
      "admin.email": "invalid_email",
    });
    expect(hasFieldErrors(errors)).toBe(true);
  });

  it("has no field errors for other problems", () => {
    const errors = fieldErrorsOf({
      ok: false,
      status: 409,
      code: "venue_slug_taken",
      errors: [],
    });
    expect(hasFieldErrors(errors)).toBe(false);
  });
});
