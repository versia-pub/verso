/**
 * How the browser reaches what only the dev server can: the second instance, to sign a user in and
 * forward requests, and photos for seeds. Only requests to this machine's names are answered.
 * @module
 */
import type { RemoteAccess } from "./remote.ts";

/** Where the browser's requests to the second instance go: `/remote/<path>` becomes `/<path>`. */
export const forwardPrefix = "/remote/";

/** Where a sign-in goes: `POST /token/<username>` answers `{ "token": "…" }`. */
export const tokenPrefix = "/token/";

/** Where the photos are: `GET /photos/<name>.jpg`. */
const photoPrefix = "/photos/";

// Matched against the path as it arrived, so no name can leave the folder.
const photoName = /^[a-z0-9-]+\.jpg$/;

/** Request headers worth sending on; the rest belong to the browser's own connection. */
const forwarded = ["accept", "authorization", "content-type"] as const;

const hosts = new Set(["localhost", "127.0.0.1"]);

const status = (code: number, message?: string): Response =>
    new Response(message ?? null, { status: code });

const photo = async (folder: string | undefined, name: string): Promise<Response> => {
    if (folder === undefined || !photoName.test(name)) return status(404);

    try {
        return new Response(await Deno.readFile(`${folder}/${name}`), {
            headers: { "content-type": "image/jpeg" },
        });
    } catch (error) {
        return error instanceof Deno.errors.NotFound ? status(404) : status(500, String(error));
    }
};

/** Answers a control request from the instance behind `remote` and the folder `photos`. */
export const controlHandler = (
    remote: RemoteAccess,
    photos?: string,
): (request: Request) => Promise<Response> =>
async (request) => {
    const url = new URL(request.url);
    if (!hosts.has(url.hostname)) return status(403);

    if (url.pathname.startsWith(photoPrefix)) {
        if (request.method !== "GET") return status(405);

        return await photo(photos, url.pathname.slice(photoPrefix.length));
    }

    if (url.pathname.startsWith(tokenPrefix)) {
        if (request.method !== "POST") return status(405);

        let username: string;
        try {
            username = decodeURIComponent(url.pathname.slice(tokenPrefix.length));
        } catch {
            return status(400);
        }
        if (username === "") return status(400);

        try {
            return Response.json({ token: await remote.signIn(username) });
        } catch (error) {
            return status(502, String(error));
        }
    }

    if (url.pathname.startsWith(forwardPrefix)) {
        // Joined as text: a path of `//host/x` would otherwise name another host.
        const target = new URL(
            remote.origin + url.pathname.slice(forwardPrefix.length - 1) + url.search,
        );

        const headers = new Headers();
        for (const name of forwarded) {
            const value = request.headers.get(name);
            if (value !== null) headers.set(name, value);
        }

        const hasBody = request.method !== "GET" && request.method !== "HEAD";
        let response: Response;
        try {
            response = await remote.fetch(target, {
                method: request.method,
                headers,
                body: hasBody ? await request.arrayBuffer() : undefined,
                redirect: "manual",
                signal: request.signal,
            });
        } catch (error) {
            return status(502, String(error));
        }

        // `fetch` has decoded the body, so its length and encoding no longer describe it.
        const answer = new Headers(response.headers);
        answer.delete("content-encoding");
        answer.delete("content-length");

        return new Response(response.body, { status: response.status, headers: answer });
    }

    return status(404);
};

/** Serves the control server on `port`, for the dev server's own machine only. */
export const serveControl = (
    port: number,
    remote: RemoteAccess,
    photos?: string,
): Deno.HttpServer =>
    Deno.serve(
        { port, hostname: "127.0.0.1", onListen: () => {} },
        controlHandler(remote, photos),
    );
