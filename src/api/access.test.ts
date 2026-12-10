import { z } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";

import { ACCESS_CLASSES, defineRoute, routeAccesses } from "./access";
import { createApi } from "./app";
import { fakeApiDeps } from "./testing";

describe("route access classes", () => {
  it("are written into the route and the OpenAPI document", () => {
    const route = defineRoute("tenant", {
      method: "get",
      path: "/orgs/{orgId}",
      request: { params: z.object({ orgId: z.uuid() }) },
      responses: { 204: { description: "Nothing" } },
    });
    expect(route["x-access"]).toBe("tenant");
    expect(route.getRoutingPath()).toBe("/orgs/:orgId");
  });

  it("are declared by every route of the API", () => {
    const routes = routeAccesses(createApi(fakeApiDeps()));
    expect(routes.length).toBeGreaterThan(0);
    for (const route of routes) {
      expect(
        ACCESS_CLASSES,
        `${route.method} ${route.path} needs an access class (defineRoute)`,
      ).toContain(route.access);
    }
  });

  it("classify the auth routes as public and /me as user", () => {
    const byRoute = Object.fromEntries(
      routeAccesses(createApi(fakeApiDeps())).map((route) => [
        `${route.method} ${route.path}`,
        route.access,
      ]),
    );
    expect(byRoute).toMatchObject({
      "GET /health": "public",
      "POST /auth/sign-in": "public",
      "GET /me": "user",
      "PUT /me/password": "user",
    });
  });
});
