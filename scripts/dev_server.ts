/**
 * Runs a throwaway Verso for the end-to-end tests and the dev server: a SQLite database and media
 * directory in a temp dir, removed when it stops. It serves the web app from `packages/web/build`.
 * With `VERSO_DEV_REMOTE_PORT` it also runs a second instance, `remote.test`, next to the first,
 * `local.test`, and the two reach each other over a fake network. Versia needs a name with a dot.
 * With `VERSO_DEV_CONTROL_PORT` too, the browser can reach `remote.test` through a control server,
 * which also serves the seeds' photos from the folder at the absolute path `VERSO_DEV_PHOTOS`. The
 * first instance takes its icon and picture from there too.
 * @module
 */
import { isAbsolute } from "node:path";
import { parseConfig } from "../app/config/config.ts";
import { setUpLogging } from "../app/kernel/logging.ts";
import { run, runMigrations } from "../app/run.ts";
import { configFor } from "../packages/web/dev/config.ts";
import { serveControl } from "../packages/web/dev/control.ts";
import { devNetwork } from "../packages/web/dev/network.ts";
import { withPages } from "../packages/web/dev/pages.ts";
import { remoteAccess } from "../packages/web/dev/remote.ts";
import { localDomain, remoteDomain, remoteOrigin } from "../packages/web/src/lib/dev/domains.ts";

/** Reads the port in the environment variable `name`, or throws. */
const portOf = (name: string): number => {
    const port = Number(Deno.env.get(name));
    if (!Number.isInteger(port)) throw new Error(`${name} is not set to a port`);

    return port;
};

/** What is at `path`, or `undefined` if nothing is. */
const infoOf = (path: string): Promise<Deno.FileInfo | undefined> =>
    Deno.stat(path).catch((error) => {
        if (error instanceof Deno.errors.NotFound) return undefined;
        throw error;
    });

/** Reads the folder in `VERSO_DEV_PHOTOS`, if it is set, or throws. */
const photosFolder = async (): Promise<string | undefined> => {
    const path = Deno.env.get("VERSO_DEV_PHOTOS");
    if (path === undefined) return undefined;

    const found = isAbsolute(path) && (await infoOf(path))?.isDirectory;
    if (!found) throw new Error(`VERSO_DEV_PHOTOS isn't an absolute path to a folder: ${path}`);

    return path;
};

/** The path of the photo `name`, if the folder has it. */
const photoAt = async (name: string): Promise<string | undefined> => {
    const path = photos && `${photos}/${name}`;
    return path && await infoOf(path) ? path : undefined;
};

const port = portOf("VERSO_DEV_PORT");
const remotePort = Deno.env.has("VERSO_DEV_REMOTE_PORT")
    ? portOf("VERSO_DEV_REMOTE_PORT")
    : undefined;

const controlPort = Deno.env.has("VERSO_DEV_CONTROL_PORT")
    ? portOf("VERSO_DEV_CONTROL_PORT")
    : undefined;
if (controlPort !== undefined && remotePort === undefined) {
    throw new Error("VERSO_DEV_CONTROL_PORT needs VERSO_DEV_REMOTE_PORT");
}

const photos = await photosFolder();

const directory = await Deno.makeTempDir({ prefix: "verso-e2e-" });

const instances = [
    {
        domain: localDomain,
        port,
        origin: Deno.env.get("VERSO_DEV_ORIGIN") ?? `http://localhost:${port}`,
        directory: `${directory}/local`,
        icon: await photoAt("server-icon.png"),
        thumbnail: await photoAt("server-cover.jpg"),
    },
    ...(remotePort === undefined ? [] : [{
        domain: remoteDomain,
        port: remotePort,
        origin: remoteOrigin,
        directory: `${directory}/remote`,
    }]),
];

const configs = await Promise.all(instances.map(async (instance) => {
    await Deno.mkdir(instance.directory);

    const parsed = await parseConfig(configFor(instance));
    if (!parsed.ok) throw new Error(`The config for ${instance.domain} is wrong:\n${parsed.error}`);

    return parsed.config;
}));

const webRoot = new URL("../packages/web/build/", import.meta.url);
// An instance is reached at its domain and, in development, at its origin's host.
const network = withPages(
    devNetwork(
        Object.fromEntries(
            instances.flatMap((instance) =>
                [instance.domain, new URL(instance.origin).hostname].map((
                    host,
                ) => [host, instance.port])
            ),
        ),
    ),
    photos,
);

let control: Deno.HttpServer | undefined;
let code = 1;
try {
    await setUpLogging(configs[0].logging);

    // `run` listens for these once it has started, so until then they would kill this process and
    // leave the temp dir behind.
    let signalled = false;
    const signals = ["SIGINT", "SIGTERM"] as const;
    const note = () => signalled = true;
    for (const signal of signals) Deno.addSignalListener(signal, note);

    let migrated = true;
    for (const config of configs) migrated &&= await runMigrations(config) === 0;

    for (const signal of signals) Deno.removeSignalListener(signal, note);

    if (signalled) code = 0;
    else if (migrated) {
        if (controlPort !== undefined && remotePort !== undefined) {
            control = serveControl(controlPort, remoteAccess(remotePort), photos);
        }

        // Each stops on SIGINT or SIGTERM.
        const running = configs.map((config) =>
            run("all", config, webRoot, network).catch((error) => {
                // deno-lint-ignore no-console -- a dev script's output
                console.error(error);
                return 1;
            })
        );
        code = await Promise.race(running);

        // One that ends alone has failed, so the rest are told to stop. This process mustn't die
        // of the signal, as the temp dir would stay.
        if (code !== 0) {
            Deno.addSignalListener("SIGTERM", () => {});
            Deno.kill(Deno.pid, "SIGTERM");
        }

        await Promise.all(running);
    }
} finally {
    await control?.shutdown();
    await Deno.remove(directory, { recursive: true });
}

Deno.exit(code);
