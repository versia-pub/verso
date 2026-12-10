/** The port the e2e server's local instance listens on. */
export const port = Number(Deno.env.get("VERSO_E2E_PORT") ?? 8137);

/** The port of the second instance, `remote.test`, which federates with the first. */
export const remotePort = port + 1000;

/** The port of the dev server's control server, which the browser reaches the second instance by. */
export const controlPort = port + 2000;
