/**
 * What the service worker keeps so the app opens without a connection, and how it answers.
 * @module
 */
import { isReserved, webCallbackPath } from "../../../../app/http/web_paths.ts";

/** The name of the worker's one cache. */
export const cacheName = "verso-app";

/** Where the app's page is fetched from and kept: an address only that page answers. */
const pageUrl = "/settings";

/** What the worker uses of a `Cache`. */
export type Store = Pick<Cache, "addAll" | "put" | "match" | "keys" | "delete">;

/**
 * How the worker answers a request: `page` is the network's reply or else the kept page, `network`
 * the network's reply alone, and `file` the kept file or else the network's. Nothing leaves the
 * request to the browser.
 */
export type Answer = "page" | "network" | "file";

/** How to answer `request`, for a worker at `origin`. */
export const answerFor = (
    request: Pick<Request, "method" | "mode" | "url">,
    origin: string,
): Answer | undefined => {
    const { origin: target, pathname } = new URL(request.url);
    if (request.method !== "GET" || target !== origin) return undefined;

    // Even a reserved path is answered: left alone, the browser would request it again after the
    // preload, which fails a one-time address such as `/oauth/callback`.
    if (request.mode === "navigate") {
        return pathname === webCallbackPath || !isReserved(pathname) ? "page" : "network";
    }

    return pathname.startsWith("/_web/immutable/") ? "file" : undefined;
};

/** Keeps the app's scripts and styles, then its page, so a kept page never lacks its files. */
export const install = async (
    cache: Store,
    files: readonly string[],
    network: typeof fetch,
): Promise<void> => {
    await cache.addAll(files.filter((path) => path.endsWith(".js") || path.endsWith(".css")));

    const page = await network(pageUrl, { headers: { accept: "text/html" } });
    if (!page.ok) throw new Error(`The app's page answered ${page.status}`);

    await cache.put(pageUrl, page);
};

/** Drops the kept files the app no longer has. */
export const prune = async (cache: Store, files: readonly string[]): Promise<void> => {
    const listed = new Set([pageUrl, ...files]);
    for (const request of await cache.keys()) {
        if (!listed.has(new URL(request.url).pathname)) await cache.delete(request);
    }
};

/** The reply to a navigation: the preloaded one, if the browser preloads, or else a new one. */
export const fromNetwork = async (
    preload: Promise<Response | undefined>,
    network: () => Promise<Response>,
): Promise<Response> => (await preload) ?? await network();

/** The network's reply to a navigation, or the kept page if the network can't be reached. */
export const openPage = async (
    open: () => Promise<Store>,
    preload: Promise<Response | undefined>,
    network: () => Promise<Response>,
): Promise<Response> => {
    try {
        return await fromNetwork(preload, network);
    } catch (error) {
        const cache = await open();
        const page = await cache.match(pageUrl, { ignoreVary: true });
        if (page === undefined) throw error;

        return page;
    }
};

/** The kept file, or else the network's, which is then kept if the file is there. */
export const openFile = async (
    open: () => Promise<Store>,
    request: Request,
    network: typeof fetch,
    waitUntil: (work: Promise<void>) => void,
): Promise<Response> => {
    // Broken storage costs only the cache, not the app.
    const cache = await open().catch(() => undefined);
    const kept = await cache?.match(request, { ignoreVary: true });
    if (kept !== undefined) return kept;

    const response = await network(request);
    if (response.ok && cache !== undefined) waitUntil(cache.put(request, response.clone()));

    return response;
};
