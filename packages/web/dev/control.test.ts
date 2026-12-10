import { assertEquals } from "@std/assert";
import { controlHandler } from "./control.ts";
import type { RemoteAccess } from "./remote.ts";

/** A second instance that records what it is asked and answers `answer`. */
const remoteAnswering = (answer: () => Response) => {
    const asked: Request[] = [];
    const remote: RemoteAccess = {
        origin: "https://remote.test",
        fetch: (input, init) => {
            asked.push(new Request(input, init));

            return Promise.resolve(answer());
        },
        signIn: (username) => Promise.resolve(`token-of-${username}`),
    };

    return { remote, asked };
};

const ask = (path: string, init?: RequestInit): Request =>
    new Request(`http://localhost:8143${path}`, init);

Deno.test("a sign-in gives the token of the user on the second instance", async () => {
    const { remote } = remoteAnswering(() => new Response());

    const response = await controlHandler(remote)(ask("/token/seed_ada_01", { method: "POST" }));

    assertEquals(await response.json(), { token: "token-of-seed_ada_01" });
});

Deno.test("a sign-in must be a POST and name a user", async () => {
    const { remote } = remoteAnswering(() => new Response());
    const handle = controlHandler(remote);

    assertEquals((await handle(ask("/token/ada"))).status, 405);
    assertEquals((await handle(ask("/token/", { method: "POST" }))).status, 400);
});

Deno.test("a request is forwarded to the second instance with its method, body and some headers", async () => {
    const { remote, asked } = remoteAnswering(() => new Response("ok", { status: 201 }));

    const response = await controlHandler(remote)(ask("/remote/api/v1/statuses?a=1", {
        method: "POST",
        headers: { authorization: "Bearer t", "content-type": "application/json", cookie: "x=1" },
        body: '{"status":"hi"}',
    }));

    assertEquals(response.status, 201);
    assertEquals(await response.text(), "ok");
    assertEquals(asked.length, 1);
    assertEquals(asked[0].url, "https://remote.test/api/v1/statuses?a=1");
    assertEquals(asked[0].method, "POST");
    assertEquals(await asked[0].text(), '{"status":"hi"}');
    assertEquals(asked[0].headers.get("authorization"), "Bearer t");
    assertEquals(asked[0].headers.get("cookie"), null);
});

Deno.test("a HEAD has no body, a call without a token sends none, and a redirect isn't followed", async () => {
    const { remote, asked } = remoteAnswering(() => new Response());

    const response = await controlHandler(remote)(ask("/remote/x", { method: "HEAD" }));

    assertEquals(response.status, 200);
    assertEquals(asked[0].headers.has("authorization"), false);
    assertEquals(asked[0].redirect, "manual");
});

Deno.test("an answer drops the length and encoding of the body it was decoded from", async () => {
    const { remote } = remoteAnswering(() =>
        new Response("body", {
            headers: { "content-encoding": "gzip", "content-length": "2", "x-kept": "yes" },
        })
    );

    const response = await controlHandler(remote)(ask("/remote/x"));

    assertEquals(response.headers.get("content-encoding"), null);
    assertEquals(response.headers.get("content-length"), null);
    assertEquals(response.headers.get("x-kept"), "yes");
});

Deno.test("a path can't name another host, and a bad escape or a failed call is an error", async () => {
    const { remote, asked } = remoteAnswering(() => new Response());
    const handle = controlHandler(remote);

    assertEquals((await handle(ask("/remote//evil.test/x"))).status, 200);
    assertEquals(asked[0].url, "https://remote.test//evil.test/x");
    assertEquals((await handle(ask("/token/%", { method: "POST" }))).status, 400);

    const failing: RemoteAccess = {
        ...remote,
        fetch: () => Promise.reject(new TypeError("No dev instance")),
        signIn: () => Promise.reject(new Error("no login")),
    };
    const broken = controlHandler(failing);

    assertEquals((await broken(ask("/remote/x"))).status, 502);
    assertEquals((await broken(ask("/token/a", { method: "POST" }))).status, 502);
});

Deno.test("a request addressed to another name is refused", async () => {
    const { remote, asked } = remoteAnswering(() => new Response());

    const response = await controlHandler(remote)(
        new Request("http://evil.test:8143/token/a", { method: "POST" }),
    );

    assertEquals(response.status, 403);
    assertEquals(asked, []);
});

Deno.test("a redirect, several cookies and an empty body pass through as they are", async () => {
    const { remote } = remoteAnswering(() =>
        new Response(null, {
            status: 302,
            headers: [["location", "/x"], ["set-cookie", "a=1"], ["set-cookie", "b=2"]],
        })
    );

    const response = await controlHandler(remote)(ask("/remote/y"));

    assertEquals(response.status, 302);
    assertEquals(response.headers.get("location"), "/x");
    assertEquals(response.headers.getSetCookie(), ["a=1", "b=2"]);
});

Deno.test("any other path is not found", async () => {
    const { remote, asked } = remoteAnswering(() => new Response());

    const response = await controlHandler(remote)(ask("/elsewhere"));

    assertEquals(response.status, 404);
    assertEquals(asked, []);
});
