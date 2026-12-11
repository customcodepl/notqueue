import {
  createRoute,
  type OpenAPIHono,
  type RouteConfig,
} from "@hono/zod-openapi";

/**
 * Who a route serves (ADR-0033), published as `x-access` in the OpenAPI
 * document. The per-endpoint isolation suite reads it from the registry and
 * fails on a route without one.
 * - `public`: no tenant data, with or without a session (health, sign-in).
 * - `user`: the signed-in user's own data, across organizations (`/me`).
 * - `tenant`: one organization's data, addressed in the path
 *   (`/orgs/{orgId}/…`); a non-member gets 404.
 * - `platform`: the operator console under `/platform/…`, across tenants;
 *   anyone signed in who isn't a platform admin gets 404 (ADR-0039).
 */
export const ACCESS_CLASSES = ["public", "user", "tenant", "platform"] as const;
export type Access = (typeof ACCESS_CLASSES)[number];

export const ACCESS_EXTENSION = "x-access";

/** `createRoute` with the route's access class. Declare every route with it. */
export function defineRoute<
  P extends string,
  R extends Omit<RouteConfig, "path"> & { path: P },
>(access: Access, config: R) {
  return createRoute({ ...config, [ACCESS_EXTENSION]: access } as R & {
    [ACCESS_EXTENSION]: Access;
  });
}

export interface RouteAccess {
  readonly method: string;
  /** In OpenAPI form, e.g. `/orgs/{orgId}`, without the base path. */
  readonly path: string;
  readonly access: Access | undefined;
}

/** Every route registered on `app` with its declared access class. */
export function routeAccesses(app: Pick<OpenAPIHono, "openAPIRegistry">) {
  const routes: RouteAccess[] = [];
  for (const definition of app.openAPIRegistry.definitions) {
    if (definition.type !== "route") continue;
    const { route } = definition;
    const access = (route as Record<string, unknown>)[ACCESS_EXTENSION];
    routes.push({
      method: route.method.toUpperCase(),
      path: route.path,
      access: ACCESS_CLASSES.includes(access as Access)
        ? (access as Access)
        : undefined,
    });
  }
  return routes;
}
