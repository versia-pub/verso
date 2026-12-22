/**
 * The web app, built from `packages/web`: its files under `/_web/`, its service worker, and the
 * page that starts it, which browsers get at any address no route serves.
 * @module
 */
import { getMimeType } from "@hono/hono/utils/mime";
import { isReserved, webCallbackPath } from "./web_paths.ts";

/** One of the web app's files, with its precompressed forms if the build made them. */
export type WebFile = {
    readonly bytes: Uint8Array<ArrayBuffer>;
    readonly type: string;
    readonly br?: Uint8Array<ArrayBuffer>;
    readonly gzip?: Uint8Array<ArrayBuffer>;
};

/** The built web app, read once at startup. */
export type WebApp = {
    /**
     * The files under `/_web/`, and the service worker if the build has one, by the path each is
     * served at, such as `/_web/version.json`.
     */
    readonly files: ReadonlyMap<string, WebFile>;
    /** The page that starts the app. */
    readonly page: Uint8Array<ArrayBuffer>;
    /** What the page may load and run, as a Content-Security-Policy. */
    readonly policy: string;
};

/** Where the web app's files are served from. */
export const webPrefix = "/_web/";

/** Where the service worker is served from: at the root, so it controls every page. */
export const serviceWorkerPath = "/service-worker.js";

/** Whether a request for `path` with `method` and `accept` should get the web app's page. */
export const opensWebApp = (method: string, path: string, accept: string): boolean =>
    (method === "GET" || method === "HEAD") &&
    accept.includes("text/html") &&
    (path === webCallbackPath || !isReserved(path));

/** The `'sha256-…'` source that allows the inline script `source`. */
const scriptHash = async (source: string): Promise<string> => {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source));
    return `'sha256-${new Uint8Array(digest).toBase64()}'`;
};

/**
 * What the page may load and run: its own files, and each inline script in the page, by hash.
 * Styles may be inline, as Svelte's transitions add them.
 */
export const pagePolicy = async (page: string): Promise<string> => {
    const inline = [...page.matchAll(/<script>([^]*?)<\/script>/g)].map((match) => match[1] ?? "");
    const hashes = await Promise.all(inline.map(scriptHash));

    return [
        "default-src 'none'",
        ["script-src 'self'", ...hashes].join(" "),
        "style-src 'self' 'unsafe-inline'",
        "font-src 'self'",
        // blob: for the composer's previews of files still uploading.
        "img-src 'self' https: blob:",
        "media-src 'self' https: blob:",
        "connect-src 'self'",
        "manifest-src 'self'",
        "base-uri 'none'",
        "form-action 'self'",
    ].join("; ");
};

/** Every file under `dir`, by its path from `dir`, such as `immutable/entry/app.js`. */
const filesUnder = async function* (dir: URL, prefix = ""): AsyncGenerator<string> {
    for await (const entry of Deno.readDir(dir)) {
        const path = `${prefix}${entry.name}`;
        if (entry.isDirectory) yield* filesUnder(new URL(`${entry.name}/`, dir), `${path}/`);
        else if (entry.isFile) yield path;
    }
};

/**
 * The coding of `file` to send for an `Accept-Encoding` header, or nothing to send it as is. The
 * highest weight wins, and brotli wins a tie.
 * @see https://www.rfc-editor.org/rfc/rfc9110#field.accept-encoding
 */
export const chooseEncoding = (
    acceptEncoding: string | undefined,
    file: WebFile,
): "br" | "gzip" | undefined => {
    const weights = new Map<string, number>();
    for (const item of (acceptEncoding ?? "").split(",")) {
        const [name = "", ...params] = item.split(";").map((part) => part.trim().toLowerCase());
        const q = params.find((param) => param.startsWith("q="));
        // A weight that isn't a number counts as 0, so the file is sent as is.
        const weight = q === undefined ? 1 : Number(q.slice(2)) || 0;
        weights.set(name, weight);
    }

    let best: "br" | "gzip" | undefined;
    let bestWeight = 0;
    for (const coding of ["br", "gzip"] as const) {
        const weight = weights.get(coding) ?? weights.get("*") ?? 0;
        if (file[coding] && weight > bestWeight) [best, bestWeight] = [coding, weight];
    }

    return best;
};

/** The contents of the file at `url`, or nothing if there is none. */
const readIfThere = async (url: URL): Promise<Uint8Array<ArrayBuffer> | undefined> => {
    try {
        return await Deno.readFile(url);
    } catch (error) {
        if (error instanceof Deno.errors.NotFound) return undefined;
        throw error;
    }
};

/** The file at `url`, with the `.br` and `.gz` files beside it, or nothing if there is none. */
const webFile = async (url: URL): Promise<WebFile | undefined> => {
    const bytes = await readIfThere(url);
    if (!bytes) return undefined;

    const br = await readIfThere(new URL(`${url.href}.br`));
    const gzip = await readIfThere(new URL(`${url.href}.gz`));
    return {
        bytes,
        type: getMimeType(url.pathname) ?? "application/octet-stream",
        ...(br && { br }),
        ...(gzip && { gzip }),
    };
};

/**
 * Reads the web app built into `root`, which ends in `/`, or nothing if it isn't built. Its files
 * are kept in memory, so serving one never touches the disk.
 */
export const loadWebApp = async (root: URL): Promise<WebApp | undefined> => {
    const page = await readIfThere(new URL("index.html", root));
    if (!page) return undefined;

    const dir = new URL(webPrefix.slice(1), root);
    const files = new Map<string, WebFile>();
    const paths = new Set(await Array.fromAsync(filesUnder(dir)));
    for (const path of paths) {
        // A `.br` or `.gz` file beside its original is that file's compressed form.
        const original = path.replace(/\.(br|gz)$/, "");
        if (original !== path && paths.has(original)) continue;

        const file = await webFile(new URL(path, dir));
        if (file) files.set(`${webPrefix}${path}`, file);
    }

    const worker = await webFile(new URL(serviceWorkerPath.slice(1), root));
    if (worker) files.set(serviceWorkerPath, worker);

    return { files, page, policy: await pagePolicy(new TextDecoder().decode(page)) };
};
