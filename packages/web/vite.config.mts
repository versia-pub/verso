import { readdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import adapter from "@sveltejs/adapter-static";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig, type Plugin } from "vite";
import denoConfig from "../../deno.json" with { type: "json" };
import { isReserved, webCallbackPath } from "../../app/http/web_paths.ts";

const origin = "http://localhost:5173";
const backendPort = 8141;
const remotePort = 8142;
const controlPort = 8143;
const backend = `http://localhost:${backendPort}`;

/** Runs a throwaway Verso, and a second instance it federates with, until the server stops. */
const throwawayVerso = (): Plugin => ({
    name: "verso-backend",
    configureServer: (server) => {
        const child = new Deno.Command(Deno.execPath(), {
            args: [
                "run",
                "--allow-read",
                "--allow-write",
                "--allow-env",
                "--allow-net",
                "--allow-run",
                // The control server forwards `request.signal`, to abort only on disconnect.
                "--unstable-no-legacy-abort",
                "scripts/dev_server.ts",
            ],
            cwd: fileURLToPath(new URL("../../", import.meta.url)),
            env: {
                VERSO_DEV_PORT: String(backendPort),
                VERSO_DEV_ORIGIN: origin,
                VERSO_DEV_REMOTE_PORT: String(remotePort),
                VERSO_DEV_CONTROL_PORT: String(controlPort),
            },
            stdout: "inherit",
            stderr: "inherit",
        }).spawn();
        const stop = (): void => child.kill("SIGTERM");

        server.httpServer?.on("close", stop);
        globalThis.addEventListener("unload", stop);

        // Login only works at `origin`, the one redirect URI the backend registers.
        server.middlewares.use((req, res, next) => {
            if (req.headers.host === new URL(origin).host) return next();

            res.writeHead(302, { location: `${origin}${req.url ?? "/"}` }).end();
        });
    },
});

const jsonImport =
    /(import\(\s*"[^"]+\.json")\s*,\s*\{\s*with:\s*\{\s*type:\s*"json"\s*\}\s*\}\s*\)/g;

/**
 * Drops `with { type: "json" }` from dynamic JSON imports. The dev server serves JSON as a
 * JavaScript module, which the browser refuses for a JSON import; Deno needs the attribute.
 */
const devJsonImports = (): Plugin => ({
    name: "verso-dev-json-imports",
    enforce: "pre",
    transform: (code, id) =>
        id.includes("/node_modules/") || !code.includes('type: "json"')
            ? undefined
            : { code: code.replaceAll(jsonImport, "$1)"), map: null },
});

const compressible = new Set([".js", ".css", ".json", ".svg", ".html", ".txt", ".map"]);

/** Writes a `.br` and a `.gz` beside the file at `path`, each if smaller. */
const compress = async (path: string): Promise<void> => {
    const bytes = await readFile(path);
    const variants = {
        br: brotliCompressSync(bytes, {
            params: {
                [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
                [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length,
            },
        }),
        gz: gzipSync(bytes, { level: 9 }),
    };
    for (const [suffix, compressed] of Object.entries(variants)) {
        if (compressed.length < bytes.length) await writeFile(`${path}.${suffix}`, compressed);
    }
};

/** Compresses each compressible file in `build/_web`, and the service worker. */
const precompress = (): Plugin => ({
    name: "verso-precompress",
    // Listed after `sveltekit()`, whose adapter writes `build/` in its own post `buildApp` hook.
    buildApp: {
        order: "post",
        handler: async () => {
            const build = fileURLToPath(new URL("build/", import.meta.url));
            const entries = await readdir(`${build}_web`, { recursive: true, withFileTypes: true });
            for (const entry of entries) {
                const extension = entry.name.slice(entry.name.lastIndexOf("."));
                if (!entry.isFile() || !compressible.has(extension)) continue;

                await compress(`${entry.parentPath}/${entry.name}`);
            }

            await compress(`${build}service-worker.js`);
        },
    },
});

/** A single-page app: one `index.html` that renders every page in the browser. */
export default defineConfig(({ command }) => ({
    plugins: [
        sveltekit({
            adapter: adapter({ fallback: "index.html" }),
            // Where the app's scripts and styles go, under the site root.
            appDir: "_web",
            // `lib/app/service-worker.ts` registers it instead, only for someone logged in.
            serviceWorker: { register: false },
            // Kit's default is the build time, which makes every build differ.
            version: { name: denoConfig.version },
        }),
        ...(command === "serve" ? [throwawayVerso(), devJsonImports()] : [precompress()]),
    ],
    // The page's policy blocks `data:` URLs, which Vite would make of small fonts and pictures.
    build: { assetsInlineLimit: 0 },
    // The backend's origin is the dev server's, so the seeded app's redirect URI matches.
    server: {
        port: 5173,
        strictPort: true,
        proxy: {
            // Only this path, so Vite's own hot reload socket isn't proxied.
            "/api/v1/streaming": { target: backend, ws: true },
            // The second instance, which only the dev server can reach.
            "^/_dev/": {
                target: `http://127.0.0.1:${controlPort}`,
                rewrite: (path) => path.replace(/^\/_dev/, ""),
            },
            "/": {
                target: backend,
                // Returning the URL has Vite serve the request itself.
                bypass: (req) => {
                    const path = new URL(req.url ?? "/", origin).pathname;
                    // The icons are in `static/`, so Vite has them even without a build.
                    const own = path === webCallbackPath || path.startsWith("/_web/icons/");
                    return own || !isReserved(path) ? req.url : undefined;
                },
            },
        },
    },
    // Vite's dev server doesn't resolve Deno workspace members on its own.
    resolve: {
        alias: {
            "@versia/client-api": fileURLToPath(new URL("../client-api/mod.ts", import.meta.url)),
        },
    },
}));
