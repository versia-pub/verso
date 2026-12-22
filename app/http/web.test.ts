import { brotliCompressSync, brotliDecompressSync, gunzipSync, gzipSync } from "node:zlib";
import { assert, assertEquals, assertRejects } from "@std/assert";
import { devLogin } from "../auth/dev_login.ts";
import { defaultSettings } from "../config/settings.ts";
import { urlBuilder } from "../kernel/urls.ts";
import { createTestContext } from "../testing/context.ts";
import { createTestApp } from "../testing/app.ts";
import { memoryRateLimitStore } from "./rate_limits.ts";
import { routes } from "../routes.ts";
import { chooseEncoding, loadWebApp, opensWebApp, pagePolicy, type WebFile } from "./web.ts";
import { isReserved, reservedPaths } from "./web_paths.ts";

/** A page like SvelteKit's: inline scripts to hash, and one loaded from a file, which isn't. */
const page = `<!doctype html>
<html>
    <head><script type="module" src="/_web/immutable/entry/app.js"></script></head>
    <body><script>start()</script><script>go()</script></body>
</html>
`;

/** The hashes of `start()` and `go()`, worked out with `openssl dgst -sha256 -binary | base64`. */
const startHash = "'sha256-DIm7WJS6ZKDYe5qFLPy+h4JFI9Bol5QmYC57mt3Fb00='";
const goHash = "'sha256-5KYv+PUboo5h+0+YAtGRPbwv5d/QxzHslP4YGnUaxRw='";

const script = "start = () => {};";
const worker = "addEventListener('fetch', () => {});";

/** A built web app in a temporary directory, removed when disposed. */
const builtApp = async (options: { readonly worker?: boolean } = {}) => {
    const dir = await Deno.makeTempDir();
    await Deno.mkdir(`${dir}/_web/immutable/entry`, { recursive: true });
    await Deno.writeTextFile(`${dir}/index.html`, page);
    await Deno.writeTextFile(`${dir}/_web/immutable/entry/app.js`, script);
    await Deno.writeFile(`${dir}/_web/immutable/entry/app.js.br`, brotliCompressSync(script));
    await Deno.writeFile(`${dir}/_web/immutable/entry/app.js.gz`, gzipSync(script));
    await Deno.writeTextFile(`${dir}/_web/immutable/entry/start.js`, script);
    await Deno.writeFile(`${dir}/_web/immutable/entry/start.js.gz`, gzipSync(script));
    await Deno.writeTextFile(`${dir}/_web/version.json`, '{"version":"1"}');
    if (options.worker) {
        await Deno.writeTextFile(`${dir}/service-worker.js`, worker);
        await Deno.writeFile(`${dir}/service-worker.js.br`, brotliCompressSync(worker));
    }

    return {
        root: new URL(`file://${dir}/`),
        [Symbol.asyncDispose]: () => Deno.remove(dir, { recursive: true }),
    };
};

/**
 * An app serving the built web app, and the response to a request for `path`. A limited app allows
 * one request every 30 seconds.
 */
const open = async (
    options: {
        readonly built?: boolean;
        readonly limited?: boolean;
        readonly worker?: boolean;
        readonly name?: string;
    } = {},
) => {
    const instance = { ...defaultSettings.instance, name: options.name };
    const test = await createTestContext({ settings: { instance } });
    const build = await builtApp(options);
    const web = options.built === false ? undefined : await loadWebApp(build.root);
    const policy = { limit: 1, windowSeconds: 30 };
    const rateLimits = options.limited
        ? { store: memoryRateLimitStore(test.clock), policy, instancePolicy: policy }
        : undefined;
    const app = createTestApp(test.ctx, routes(test.ctx.settings), { web, rateLimits });

    const request = async (path: string, init: RequestInit = {}, peer = "203.0.113.9") => {
        const response = await app.request(path, init, { remoteAddr: { hostname: peer } });
        const bytes = new Uint8Array(await response.arrayBuffer());
        // The test app doesn't decode a response, so `bytes` are as sent.
        const body = new TextDecoder().decode(bytes);
        return { status: response.status, headers: response.headers, body, bytes };
    };

    return {
        ...test,
        request,
        [Symbol.asyncDispose]: async () => {
            await build[Symbol.asyncDispose]();
            await test[Symbol.asyncDispose]();
        },
    };
};

const browser = { accept: "text/html,application/xhtml+xml,*/*;q=0.8" };

Deno.test("a built web app is read with its files' types and its inline scripts' hashes", async () => {
    await using build = await builtApp();

    const web = await loadWebApp(build.root);

    assert(web);
    assertEquals(new TextDecoder().decode(web.page), page);
    assertEquals([...web.files.keys()].sort(), [
        "/_web/immutable/entry/app.js",
        "/_web/immutable/entry/start.js",
        "/_web/version.json",
    ]);
    assertEquals(
        web.files.get("/_web/immutable/entry/app.js")?.type,
        "text/javascript; charset=utf-8",
    );
    assertEquals(web.files.get("/_web/version.json")?.type, "application/json");
    assertEquals(
        web.policy,
        `default-src 'none'; script-src 'self' ${startHash} ${goHash}; ` +
            "style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' https: blob:; " +
            "media-src 'self' https: blob:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'",
    );
});

Deno.test("a file's .br and .gz files are its compressed forms, not files of their own", async () => {
    await using build = await builtApp();
    await Deno.writeFile(`${(build.root.pathname)}_web/lone.gz`, gzipSync("lone"));

    const web = await loadWebApp(build.root);

    assert(web);
    assertEquals([...web.files.keys()].sort(), [
        "/_web/immutable/entry/app.js",
        "/_web/immutable/entry/start.js",
        "/_web/lone.gz",
        "/_web/version.json",
    ]);
    const file = web.files.get("/_web/immutable/entry/app.js");
    assertEquals(
        new TextDecoder().decode(brotliDecompressSync(file?.br ?? new Uint8Array())),
        script,
    );
    assertEquals(new TextDecoder().decode(gunzipSync(file?.gzip ?? new Uint8Array())), script);
    assertEquals(web.files.get("/_web/version.json")?.br, undefined);
    assertEquals(web.files.get("/_web/lone.gz")?.gzip, undefined);
});

Deno.test("a web app that isn't built is nothing", async () => {
    const dir = await Deno.makeTempDir();

    try {
        assertEquals(await loadWebApp(new URL(`file://${dir}/missing/`)), undefined);
    } finally {
        await Deno.remove(dir, { recursive: true });
    }
});

Deno.test("a web app that can't be read is an error", async () => {
    await using build = await builtApp();
    await Deno.remove(new URL("index.html", build.root));
    await Deno.mkdir(new URL("index.html", build.root));

    await assertRejects(() => loadWebApp(build.root));
});

Deno.test("a browser gets the web app's page at an address no route serves", async () => {
    await using test = await open();

    for (const path of ["/home", "/settings/profile", "/apiary", "/oauth/web-callback"]) {
        const response = await test.request(path, { headers: browser });

        assertEquals(response.status, 200, path);
        assertEquals(response.body, page);
        assertEquals(response.headers.get("content-type"), "text/html; charset=utf-8");
        assertEquals(response.headers.get("cache-control"), "no-cache");
        assertEquals(response.headers.get("vary"), "accept");
    }
});

Deno.test("the web app's page may run its own scripts and nothing else, and can't be framed", async () => {
    await using test = await open();

    const response = await test.request("/home", { headers: browser });

    const policy = response.headers.get("content-security-policy") ?? "";
    assert(policy.startsWith("default-src 'none'; script-src 'self' "), policy);
    assert(policy.includes(startHash), policy);
    assert(policy.endsWith("; frame-ancestors 'none'"), policy);
    assertEquals(response.headers.get("x-frame-options"), "DENY");
});

Deno.test("a page's policy allows each of its inline scripts by hash, and not its other scripts", async () => {
    const policy = await pagePolicy(page);

    assert(policy.includes(`script-src 'self' ${startHash} ${goHash};`), policy);
    assert(!policy.includes("app.js"), policy);
    assert(policy.includes("media-src 'self' https: blob:;"), policy);
});

Deno.test("a HEAD request for a page gets its headers", async () => {
    await using test = await open();

    const response = await test.request("/home", { method: "HEAD", headers: browser });

    assertEquals(response.status, 200);
    assertEquals(response.headers.get("content-type"), "text/html; charset=utf-8");
});

Deno.test("an address no route serves is still a 404 for anything but a browser opening it", async () => {
    await using test = await open();

    const cases: [string, RequestInit][] = [
        ["/home", {}],
        ["/home", { headers: { accept: "application/json" } }],
        ["/home", { method: "POST", headers: browser }],
        ["/api/v1/nothing", { headers: browser }],
        ["/api", { headers: browser }],
        ["/oauth/web-callback/more", { headers: browser }],
        ["/oauth/nothing", { headers: browser }],
        ["/_web/immutable/missing.js", { headers: browser }],
    ];
    for (const [path, init] of cases) {
        const response = await test.request(path, init);

        assertEquals(response.status, 404, `${init.method ?? "GET"} ${path}`);
        assertEquals(JSON.parse(response.body), { error: "Record not found" });
    }
});

Deno.test("without a built web app, every address no route serves is a 404", async () => {
    await using test = await open({ built: false });

    const response = await test.request("/home", { headers: browser });

    assertEquals(response.status, 404);
});

Deno.test("the web app's files are served with their types, and cached if they never change", async () => {
    await using test = await open();

    const app = await test.request("/_web/immutable/entry/app.js");
    const version = await test.request("/_web/version.json");

    assertEquals(app.status, 200);
    assertEquals(app.body, script);
    assertEquals(app.headers.get("content-type"), "text/javascript; charset=utf-8");
    assertEquals(app.headers.get("cache-control"), "public, max-age=31536000, immutable");
    assertEquals(
        app.headers.get("content-security-policy"),
        "default-src 'none'; frame-ancestors 'none'",
    );

    assertEquals(version.status, 200);
    assertEquals(version.body, '{"version":"1"}');
    assertEquals(version.headers.get("content-type"), "application/json");
    assertEquals(version.headers.get("cache-control"), "no-cache");
    assertEquals(version.headers.get("content-encoding"), null);
    assertEquals(version.headers.get("vary"), null);
});

Deno.test("a file is sent compressed in the best form the client accepts", async () => {
    await using test = await open();
    const path = "/_web/immutable/entry/app.js";
    const get = (acceptEncoding?: string) =>
        test.request(
            path,
            acceptEncoding === undefined ? {} : { headers: { "accept-encoding": acceptEncoding } },
        );

    const both = await get("gzip, br");
    const gzip = await get("gzip");

    assertEquals(both.headers.get("content-encoding"), "br");
    assertEquals(new TextDecoder().decode(brotliDecompressSync(both.bytes)), script);
    assertEquals(gzip.headers.get("content-encoding"), "gzip");
    assertEquals(new TextDecoder().decode(gunzipSync(gzip.bytes)), script);
    for (const response of [both, gzip]) {
        assertEquals(response.headers.get("vary"), "accept-encoding");
        assertEquals(response.headers.get("content-type"), "text/javascript; charset=utf-8");
        assertEquals(response.headers.get("cache-control"), "public, max-age=31536000, immutable");
    }

    for (const accepted of [undefined, "identity", "br;q=0, gzip;q=0"]) {
        const plain = await get(accepted);

        assertEquals(plain.body, script, accepted);
        assertEquals(plain.headers.get("content-encoding"), null, accepted);
        assertEquals(plain.headers.get("vary"), "accept-encoding", accepted);
    }

    const gzipOnly = await test.request("/_web/immutable/entry/start.js");

    assertEquals(gzipOnly.headers.get("vary"), "accept-encoding");
});

Deno.test("an encoding is chosen by weight, then by brotli first", () => {
    const bytes = new Uint8Array();
    const both: WebFile = { bytes, type: "text/plain", br: bytes, gzip: bytes };
    const gzipOnly: WebFile = { bytes, type: "text/plain", gzip: bytes };
    const plain: WebFile = { bytes, type: "text/plain" };

    assertEquals(chooseEncoding("gzip, br", both), "br");
    assertEquals(chooseEncoding("gzip;q=1, br;q=0.5", both), "gzip");
    assertEquals(chooseEncoding("gzip;q=0.8, br", both), "br");
    assertEquals(chooseEncoding("gzip;q=0.5, br;q=0.5", both), "br");
    assertEquals(chooseEncoding("*", both), "br");
    assertEquals(chooseEncoding("br;q=0, *", both), "gzip");
    assertEquals(chooseEncoding("gzip;q=0.2, *;q=0.1", both), "gzip");
    assertEquals(chooseEncoding("*;q=0", both), undefined);
    assertEquals(chooseEncoding("BR", both), "br");
    assertEquals(chooseEncoding("  gzip ; Q=0.4 ,  br ; q=0.9 ", both), "br");
    assertEquals(chooseEncoding("br", gzipOnly), undefined);
    assertEquals(chooseEncoding("br, gzip", gzipOnly), "gzip");
    assertEquals(chooseEncoding("br, gzip", plain), undefined);
    assertEquals(chooseEncoding("identity", both), undefined);
    assertEquals(chooseEncoding("", both), undefined);
    assertEquals(chooseEncoding(undefined, both), undefined);
    // A weight that isn't a number counts as 0.
    assertEquals(chooseEncoding("br;q=high, gzip", both), "gzip");
});

Deno.test("the web app's files are limited apart from other requests, which pages count as", async () => {
    await using test = await open({ limited: true });
    const app = () => test.request("/_web/immutable/entry/app.js");

    for (let i = 0; i < 10; i++) assertEquals((await app()).status, 200);
    assertEquals((await app()).status, 429);

    assertEquals((await test.request("/home", { headers: browser })).status, 200);
    assertEquals((await test.request("/home", { headers: browser })).status, 429);
});

Deno.test("the manifest is served under the instance's name, and checked on every use", async () => {
    await using test = await open({ name: "Tea Room" });

    const response = await test.request("/manifest.webmanifest", { headers: browser });
    const head = await test.request("/manifest.webmanifest", { method: "HEAD" });

    assertEquals(response.status, 200);
    assertEquals(JSON.parse(response.body).name, "Tea Room");
    assertEquals(response.headers.get("content-type"), "application/manifest+json");
    assertEquals(response.headers.get("cache-control"), "no-cache");
    assertEquals(head.status, 200);
    assertEquals(head.headers.get("content-type"), "application/manifest+json");
    assertEquals(head.body, "");
});

Deno.test("the manifest of an instance without a name has its domain's", async () => {
    await using test = await open();

    const response = await test.request("/manifest.webmanifest");

    assertEquals(JSON.parse(response.body).name, "social.example");
});

Deno.test("the service worker is served from the root, compressed, and checked on every use", async () => {
    await using test = await open({ worker: true });

    const plain = await test.request("/service-worker.js");
    const br = await test.request("/service-worker.js", { headers: { "accept-encoding": "br" } });

    assertEquals(plain.status, 200);
    assertEquals(plain.body, worker);
    assertEquals(br.headers.get("content-encoding"), "br");
    assertEquals(new TextDecoder().decode(brotliDecompressSync(br.bytes)), worker);
    for (const response of [plain, br]) {
        assertEquals(response.headers.get("content-type"), "text/javascript; charset=utf-8");
        assertEquals(response.headers.get("cache-control"), "no-cache");
        assertEquals(response.headers.get("vary"), "accept-encoding");
    }
});

Deno.test("the service worker's policy lets it fetch from this site, and nothing else", async () => {
    await using test = await open({ worker: true });

    const response = await test.request("/service-worker.js");

    assertEquals(
        response.headers.get("content-security-policy"),
        "default-src 'none'; connect-src 'self'; frame-ancestors 'none'",
    );
});

Deno.test("without a worker or a build, a browser gets a 404 for the root files", async () => {
    await using unbuilt = await open({ built: false });
    await using built = await open();

    for (
        const [test, path] of [
            [unbuilt, "/manifest.webmanifest"],
            [unbuilt, "/service-worker.js"],
            [built, "/service-worker.js"],
        ] as const
    ) {
        const response = await test.request(path, { headers: browser });

        assertEquals(response.status, 404, path);
        assertEquals(JSON.parse(response.body), { error: "Record not found" });
    }
});

Deno.test("the manifest and the worker are counted with the web app's files", async () => {
    await using test = await open({ limited: true, worker: true });
    const paths = ["/manifest.webmanifest", "/service-worker.js"];

    for (let i = 0; i < 10; i++) {
        assertEquals((await test.request(paths[i % 2] ?? "")).status, 200);
    }

    for (const path of [...paths, "/_web/version.json"]) {
        assertEquals((await test.request(path)).status, 429, path);
    }
});

Deno.test("reserved paths match whole segments", () => {
    assert(isReserved("/api"));
    assert(isReserved("/api/v1/accounts"));
    assert(!isReserved("/apiary"));
    assert(!isReserved("/"));
    assert(opensWebApp("GET", "/oauth/web-callback", "text/html"));
    assert(!opensWebApp("GET", "/oauth/authorize", "text/html"));
});

Deno.test("every route is under a reserved path, so the web app never takes its addresses", () => {
    const dev = devLogin(true, urlBuilder("social.example"));
    const all = [...routes(defaultSettings), ...dev.routes];

    const outside = all.map((route) => route.path).filter((path) => !isReserved(path));

    assertEquals(outside, []);
    assert(reservedPaths.includes("/_web"));
});
