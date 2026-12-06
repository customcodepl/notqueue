import { expect, test } from "@playwright/test";

// The production build serves /api/v1 through the Next.js route handler.
// Locally E2E runs on the local Supabase stack (see playwright.config.ts); on
// a preview /health reaches Supabase staging. The 503 path is unit-tested.

test("serves the OpenAPI document", async ({ request }) => {
  const response = await request.get("/api/v1/openapi.json");

  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toMatch(/^application\/json/);
  const document = (await response.json()) as {
    openapi: string;
    paths: Record<string, unknown>;
  };
  expect(document.openapi).toBe("3.1.0");
  expect(document.paths).toHaveProperty("/api/v1/health");
});

test(
  "health answers 200 on the local stack",
  { tag: "@local" },
  async ({ request }) => {
    const response = await request.get("/api/v1/health");

    expect(response.status()).toBe(200);
    const headers = response.headers();
    expect(headers["cache-control"]).toBe("no-store");
    expect(headers["x-request-id"]).toBeTruthy();
    expect(await response.json()).toMatchObject({
      status: "ok",
      serverTime: expect.stringMatching(/Z$/),
    });
  },
);

test(
  "health answers 200 from fra1 with the deployed version",
  { tag: "@preview" },
  async ({ request }) => {
    const expectedVersion = process.env.EXPECTED_VERSION;
    if (!expectedVersion) throw new Error("Set EXPECTED_VERSION (short SHA).");

    // The first function call on a fresh preview is a cold start.
    const response = await request.get("/api/v1/health", { timeout: 30_000 });

    expect(response.status()).toBe(200);
    const headers = response.headers();
    expect(headers["cache-control"]).toBe("no-store");
    expect(headers["x-request-id"]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(await response.json()).toMatchObject({
      status: "ok",
      serverTime: expect.stringMatching(/Z$/),
      version: expectedVersion,
      region: "fra1",
    });
  },
);

test("unknown API paths answer 404 problem+json", async ({ request }) => {
  const response = await request.get("/api/v1/nope");

  expect(response.status()).toBe(404);
  expect(response.headers()["content-type"]).toBe("application/problem+json");
  expect(await response.json()).toMatchObject({ code: "not_found" });
});
