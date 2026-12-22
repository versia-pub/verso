/**
 * The addresses the backend serves, and the one of them the web app serves too.
 * @module
 */

/**
 * Where browsers land after logging in to the web app, as the seeded app's redirect URI. It is
 * under `/oauth`, so it is the one reserved path that gets the page.
 */
export const webCallbackPath = "/oauth/web-callback";

/**
 * Paths that only routes serve, so a browser opening an address under one that no route serves
 * gets a 404, not the web app.
 */
export const reservedPaths: readonly string[] = [
    "/.versia",
    "/.well-known",
    "/_web",
    "/accounts",
    "/api",
    "/docs",
    "/health",
    "/instance",
    "/manifest.webmanifest",
    "/media",
    "/metrics",
    "/nodeinfo",
    "/oauth",
    "/openapi.json",
    "/service-worker.js",
];

/** Whether `path` is one of `reservedPaths` or under one. */
export const isReserved = (path: string): boolean =>
    reservedPaths.some((reserved) => path === reserved || path.startsWith(`${reserved}/`));
