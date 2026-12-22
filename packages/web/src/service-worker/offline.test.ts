import { assertEquals, assertRejects } from "@std/assert";
import {
    answerFor,
    fromNetwork,
    install,
    openFile,
    openPage,
    prune,
    type Store,
} from "./offline.ts";

const origin = "https://verso.test";
const url = (path: RequestInfo | URL): string =>
    new URL(path instanceof Request ? path.url : path, origin).href;
const get = (path: string, mode: RequestMode = "no-cors") => ({
    method: "GET",
    mode,
    url: url(path),
});

/**
 * A cache in memory, which holds replies by address. `addAll` doesn't fetch. The replies vary, and
 * no request has the headers they were kept for.
 */
const fakeCache = (...paths: string[]) => {
    const held = new Map(
        paths.map((
            path,
        ) => [url(path), new Response(`kept ${path}`, { headers: { vary: "accept" } })]),
    );
    const store: Store = {
        addAll: (requests) => {
            for (const request of requests) held.set(url(request), new Response("added"));
            return Promise.resolve();
        },
        put: (request, response) => {
            held.set(url(request), response);
            return Promise.resolve();
        },
        match: (request, options) => {
            const kept = held.get(url(request));
            const matches = options?.ignoreVary || !kept?.headers.has("vary");
            return Promise.resolve(matches ? kept?.clone() : undefined);
        },
        keys: () => Promise.resolve([...held.keys()].map((key) => new Request(key))),
        delete: (request) => Promise.resolve(held.delete(url(request))),
    };

    return { store, paths: () => [...held.keys()].map((key) => new URL(key).pathname) };
};

const replying = (status: number, body = "network"): typeof fetch => () =>
    Promise.resolve(new Response(body, { status }));
const broken = (): Promise<Store> => Promise.reject(new DOMException("Broken", "UnknownError"));
const unreachable = (): Promise<never> => Promise.reject(new TypeError("Failed to fetch"));

Deno.test("an address the app shows gets the network's reply, or else the kept page", () => {
    for (const path of ["/", "/@alice", "/settings", "/tags/x", "/oauth/web-callback?code=1"]) {
        assertEquals(answerFor(get(path, "navigate"), origin), "page", path);
    }
    assertEquals(answerFor(get("/mediation", "navigate"), origin), "page");
});

Deno.test("an address the server keeps to itself gets the network's reply alone", () => {
    const paths = [
        "/oauth/authorize",
        "/oauth/callback?code=1",
        "/media/x",
        "/api/v1/statuses",
        "/_web/version.json",
        "/_web/immutable/x.js",
        "/manifest.webmanifest",
        "/service-worker.js",
    ];
    for (const path of paths) {
        assertEquals(answerFor(get(path, "navigate"), origin), "network", path);
    }
});

Deno.test("only the app's hashed files are answered among its other requests", () => {
    assertEquals(answerFor(get("/_web/immutable/x.js"), origin), "file");

    const paths = [
        "/",
        "/@alice",
        "/_web/version.json",
        "/_web/icons/icon.svg",
        "/api/v1/timelines/home",
        "/media/x",
    ];
    for (const path of paths) assertEquals(answerFor(get(path), origin), undefined, path);
});

Deno.test("other methods and other origins are left to the browser", () => {
    const post = { ...get("/", "navigate"), method: "POST" };
    const away = get("https://remote.test/_web/immutable/x.js");

    assertEquals(answerFor(post, origin), undefined);
    assertEquals(answerFor(away, origin), undefined);
    assertEquals(answerFor(get("https://remote.test/", "navigate"), origin), undefined);
});

Deno.test("a navigation takes the preloaded reply, or asks the network without one", async () => {
    let asked = 0;
    const network = () => {
        asked++;
        return Promise.resolve(new Response("fetched"));
    };

    const preloaded = await fromNetwork(Promise.resolve(new Response("preloaded")), network);
    assertEquals([await preloaded.text(), asked], ["preloaded", 0]);

    const fetched = await fromNetwork(Promise.resolve(undefined), network);
    assertEquals([await fetched.text(), asked], ["fetched", 1]);
});

Deno.test("a page from the network is passed on, errors included", async () => {
    const { store } = fakeCache("/settings");

    for (const status of [200, 500]) {
        const response = await openPage(
            () => Promise.resolve(store),
            Promise.resolve(undefined),
            () => replying(status)("/"),
        );

        assertEquals([response.status, await response.text()], [status, "network"]);
    }
});

Deno.test("an unreachable network gets the kept page", async () => {
    const { store } = fakeCache("/settings");

    const fetched = await openPage(
        () => Promise.resolve(store),
        Promise.resolve(undefined),
        unreachable,
    );
    const preloaded = await openPage(() => Promise.resolve(store), unreachable(), unreachable);

    assertEquals(await fetched.text(), "kept /settings");
    assertEquals(await preloaded.text(), "kept /settings");
});

Deno.test("an unreachable network with no kept page fails as it would without a worker", async () => {
    const { store } = fakeCache();

    await assertRejects(
        () => openPage(() => Promise.resolve(store), Promise.resolve(undefined), unreachable),
        TypeError,
        "Failed to fetch",
    );
});

Deno.test("a kept file is answered without the network", async () => {
    const { store } = fakeCache("/_web/immutable/x.js");
    const request = new Request(url("/_web/immutable/x.js"));

    const response = await openFile(() => Promise.resolve(store), request, unreachable, () => {});

    assertEquals(await response.text(), "kept /_web/immutable/x.js");
});

Deno.test("a file not kept yet is fetched and then kept", async () => {
    const { store } = fakeCache();
    const request = new Request(url("/_web/immutable/a.woff2"));
    const work: Promise<void>[] = [];

    const response = await openFile(
        () => Promise.resolve(store),
        request,
        replying(200),
        (p) => work.push(p),
    );
    await Promise.all(work);

    assertEquals(await response.text(), "network");
    assertEquals(await (await store.match(request))?.text(), "network");
});

Deno.test("broken storage doesn't stop a page or a file from the network", async () => {
    const work: Promise<void>[] = [];
    const request = new Request(url("/_web/immutable/x.js"));

    const page = await openPage(broken, Promise.resolve(undefined), () => replying(200)("/"));
    const file = await openFile(broken, request, replying(200), (p) => work.push(p));

    assertEquals([await page.text(), await file.text()], ["network", "network"]);
    assertEquals(work, []);
});

Deno.test("a missing file isn't kept", async () => {
    const { store, paths } = fakeCache();
    const request = new Request(url("/_web/immutable/gone.js"));
    const work: Promise<void>[] = [];

    const response = await openFile(
        () => Promise.resolve(store),
        request,
        replying(404),
        (p) => work.push(p),
    );

    assertEquals([response.status, work.length, paths()], [404, 0, []]);
});

Deno.test("installing keeps the scripts and styles, then the page as a browser gets it", async () => {
    const { store, paths } = fakeCache();
    const asked: [string, string | null][] = [];
    const network: typeof fetch = (input, init) => {
        asked.push([url(input), new Headers(init?.headers).get("accept")]);
        return Promise.resolve(new Response("page"));
    };

    await install(store, ["/_web/immutable/a.js", "/_web/immutable/f.woff2", "/b.css"], network);

    assertEquals(paths(), ["/_web/immutable/a.js", "/b.css", "/settings"]);
    assertEquals(asked, [[url("/settings"), "text/html"]]);
});

Deno.test("installing fails if the page does, and keeps none", async () => {
    for (const network of [replying(503), unreachable]) {
        const { store, paths } = fakeCache();

        await assertRejects(() => install(store, ["/a.js"], network));

        assertEquals(paths(), ["/a.js"]);
    }
});

Deno.test("installing leaves the kept page alone if a file fails", async () => {
    const { store } = fakeCache("/settings");
    const failing: Store = { ...store, addAll: unreachable };

    await assertRejects(() => install(failing, ["/a.js"], replying(200, "new page")), TypeError);

    assertEquals(
        await (await store.match("/settings", { ignoreVary: true }))?.text(),
        "kept /settings",
    );
});

Deno.test("activating drops what the app no longer lists, but not its page", async () => {
    const { store, paths } = fakeCache(
        "/_web/immutable/old.js",
        "/_web/immutable/new.js",
        "/_web/immutable/font.woff2",
        "/settings",
    );

    await prune(store, ["/_web/immutable/new.js", "/_web/immutable/font.woff2"]);

    assertEquals(paths(), [
        "/_web/immutable/new.js",
        "/_web/immutable/font.woff2",
        "/settings",
    ]);
});
