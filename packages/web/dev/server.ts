/**
 * Runs a throwaway Verso for the end-to-end tests and the dev server: a SQLite database and media
 * directory in a temp dir, removed when it stops. It serves the web app from `packages/web/build`.
 * @module
 */
const port = Number(Deno.env.get("VERSO_DEV_PORT"));
if (!Number.isInteger(port)) throw new Error("VERSO_DEV_PORT is not set to a port");

const origin = Deno.env.get("VERSO_DEV_ORIGIN") ?? `http://localhost:${port}`;

const root = new URL("../../../", import.meta.url);
const directory = await Deno.makeTempDir({ prefix: "verso-e2e-" });
const config = `${directory}/config.toml`;

await Deno.writeTextFile(
    config,
    `
mode = "development"
domain = "localhost"
database = { sqlite = "${directory}/verso.db" }

[media]
storage = { filesystem = "${directory}/media" }

[http]
port = ${port}
origin = "${origin}"

# Seeding test data or many e2e runs would pass the default of 300 per window.
[http.rate_limit]
limit = 100000

# Seeds make polls that end within seconds.
[limits]
poll_min_seconds = 1

[auth]
dev_login = true

[logging]
level = "warning"
`,
);

/** Runs `app/main.ts` with `command`, with the permissions of the root `verso` task. */
const verso = (command: string): Deno.ChildProcess =>
    new Deno.Command(Deno.execPath(), {
        args: [
            "run",
            "--allow-net",
            "--allow-read",
            "--allow-write",
            "--allow-env",
            "--allow-run=vips,vipsheader",
            "app/main.ts",
            "--config",
            config,
            command,
        ],
        cwd: root,
        stdout: "inherit",
        stderr: "inherit",
    }).spawn();

let child: Deno.ChildProcess | undefined;
let running = false;
let stopped = false;

/** Runs `command` as the child, and resolves with how it ended. */
const run = async (command: string): Promise<Deno.CommandStatus> => {
    child = verso(command);
    running = true;

    try {
        return await child.status;
    } finally {
        running = false;
    }
};

const stop = (): void => {
    stopped = true;
    if (running) child?.kill("SIGTERM");
};
Deno.addSignalListener("SIGTERM", stop);
Deno.addSignalListener("SIGINT", stop);

let code = 1;
try {
    const migrated = await run("migrate");

    if (migrated.success && !stopped) code = (await run("all")).code;
} finally {
    await Deno.remove(directory, { recursive: true });
}

Deno.exit(stopped ? 0 : code);
