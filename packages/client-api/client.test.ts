import { assertEquals, assertInstanceOf, assertRejects } from "@std/assert";
import {
    ApiError,
    Client,
    createPkce,
    Stream,
    type StreamEvent,
    UnexpectedResponse,
} from "./client.ts";
import { account } from "./testing.ts";

/** A client whose requests `answer` answers, and the requests it was sent. */
const fake = (answer: (request: Request) => Response, token?: string) => {
    const sent: Request[] = [];
    const client = new Client("https://social.example", {
        token,
        fetch: (input, init) => {
            const request = new Request(input, init);
            sent.push(request);
            return Promise.resolve(answer(request));
        },
    });

    return { client, sent };
};

const json = (body: unknown, init: ResponseInit = {}) => Response.json(body, init);

Deno.test("each value in a path is escaped, so it can't reach another route", async () => {
    const { client, sent } = fake(() => json(account));

    await client.accounts.get("../../oauth/revoke?x=1#y");

    assertEquals(
        new URL(sent[0].url).pathname,
        "/api/v1/accounts/..%2F..%2Foauth%2Frevoke%3Fx%3D1%23y",
    );
});

Deno.test("requests carry the token, and only to the instance", async () => {
    const { client, sent } = fake(() => json(account), "s3cret");

    await client.accounts.lookup("alice@other.example");

    assertEquals(sent[0].headers.get("authorization"), "Bearer s3cret");
    assertEquals(
        sent[0].url,
        "https://social.example/api/v1/accounts/lookup?acct=alice%40other.example",
    );
});

Deno.test("a raw status keeps the fields the schema doesn't know", async () => {
    const { client, sent } = fake(() => json({ id: "1", newer_field: true }), "s3cret");

    const body = await client.statuses.getRaw("1");

    assertEquals(body, { id: "1", newer_field: true });
    assertEquals(sent[0].headers.get("authorization"), "Bearer s3cret");
    assertEquals(sent[0].url, "https://social.example/api/v1/statuses/1");
});

Deno.test("reading a raw status passes the signal on", async () => {
    const { client, sent } = fake(() => json({ id: "1" }));

    await client.statuses.getRaw("1", { signal: AbortSignal.abort() });

    assertEquals(sent[0].signal.aborted, true);
});

Deno.test("a failure is an ApiError, with the instance's error", async () => {
    const { client } = fake(() => json({ error: "Too many requests" }, { status: 429 }));

    const error = await assertRejects(() => client.accounts.get("1"), ApiError);

    assertEquals(error.status, 429);
    assertEquals(error.error, "Too many requests");
});

Deno.test("a request that doesn't validate gives the problems with each field", async () => {
    const { client } = fake(() =>
        json({
            error: "Validation failed",
            error_description: "body.status: Required",
            details: { "body.status": ["Required"] },
        }, { status: 422 })
    );

    const error = await assertRejects(() => client.statuses.post({}), ApiError);

    assertEquals(error.description, "body.status: Required");
    assertEquals(error.details, { "body.status": ["Required"] });
});

Deno.test("a failure without a JSON body is named by its status", async () => {
    const { client } = fake(() => new Response("<html>Bad gateway</html>", { status: 502 }));

    const error = await assertRejects(() => client.instance.get(), ApiError);

    assertEquals([error.status, error.description], [502, undefined]);
});

Deno.test("a success that isn't what the method gives is refused", async () => {
    const { client } = fake(() => json({ id: "1" }));

    const error = await assertRejects(() => client.accounts.get("1"), UnexpectedResponse);

    assertEquals(error.status, 200);
});

Deno.test("pages follow the instance's Link header, and arrays are sent Rails-style", async () => {
    const pages: Record<string, Response> = {
        "1": json([], {
            headers: {
                link: '<https://social.example/api/v1/accounts/1/statuses?max_id=b>; rel="next", ' +
                    '<https://social.example/api/v1/accounts/1/statuses?min_id=c>; rel="prev"',
            },
        }),
        b: json([]),
    };
    const { client, sent } = fake((request) =>
        pages[new URL(request.url).searchParams.get("max_id") ?? "1"]
    );

    const first = await client.accounts.statuses("1", { limit: 2, pinned: true });
    assertEquals(first.hasNext, true);

    const second = await first.next();
    assertEquals([second?.hasNext, await second?.next()], [false, undefined]);
    assertEquals(sent.map((request) => new URL(request.url).search), [
        "?limit=2&pinned=true",
        "?max_id=b",
    ]);
});

Deno.test("a page follows the prev link to the newer page, if the instance links one", async () => {
    const link = '<https://social.example/api/v1/bookmarks?min_id=c>; rel="prev"';
    const { client, sent } = fake((request) =>
        new URL(request.url).searchParams.has("min_id") ? json([]) : json([], { headers: { link } })
    );

    const first = await client.bookmarks.list();
    const newer = await first.previous();

    assertEquals([newer?.items, await newer?.previous()], [[], undefined]);
    assertEquals(sent.map((request) => new URL(request.url).search), ["", "?min_id=c"]);
});

Deno.test("a page never sends the token to a link on another host", async () => {
    const { client, sent } = fake(
        () => json([], { headers: { link: '<https://evil.example/steal>; rel="next"' } }),
        "s3cret",
    );

    const page = await client.accounts.statuses("1");

    await assertRejects(() => page.next(), Error, "isn't on https://social.example");
    assertEquals(sent.length, 1);
});

Deno.test("uploads are sent as forms, without the fields left out", async () => {
    const { client, sent } = fake(() => json({}, { status: 500 }));
    const file = new File([new Uint8Array([1, 2, 3])], "red.png", { type: "image/png" });

    await assertRejects(() => client.media.upload({ file, description: undefined, focus: "0,0" }));

    const form = await sent[0].formData();
    assertEquals([...form.keys()], ["file", "focus"]);
    assertInstanceOf(form.get("file"), File);
});

Deno.test("media is updated with JSON, or with a form to give it a thumbnail", async () => {
    const { client, sent } = fake(() => json({}, { status: 500 }));
    const thumbnail = new File([new Uint8Array([1])], "still.png", { type: "image/png" });

    await assertRejects(() => client.media.update("1", { description: "Red" }));
    await assertRejects(() => client.media.update("1", { thumbnail, description: "Red" }));

    assertEquals(await sent[0].json(), { description: "Red" });
    const form = await sent[1].formData();
    assertEquals(form.get("description"), "Red");
    assertInstanceOf(form.get("thumbnail"), File);
});

Deno.test("the authorize URL asks for a code, with a PKCE challenge of the verifier", async () => {
    const { client } = fake(() => json({}));
    const pkce = await createPkce();

    const url = client.oauth.authorizationUrl({
        client_id: "app",
        redirect_uri: "https://app.example/back",
        scopes: ["read", "write:statuses"],
        state: "xyz",
        code_challenge: pkce.challenge,
    });

    assertEquals(url.origin + url.pathname, "https://social.example/oauth/authorize");
    assertEquals(Object.fromEntries(url.searchParams), {
        response_type: "code",
        client_id: "app",
        redirect_uri: "https://app.example/back",
        scope: "read write:statuses",
        state: "xyz",
        code_challenge: pkce.challenge,
        code_challenge_method: "S256",
    });

    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pkce.verifier));
    const base64 = btoa(String.fromCharCode(...new Uint8Array(digest)));
    assertEquals(
        pkce.challenge,
        base64.replaceAll("+", "-").replaceAll("/", "_").replace(/=$/, ""),
    );
    assertEquals(pkce.verifier.length, 43);
});

Deno.test("forms name nested fields as Rails does, and leave out those not given", async () => {
    const { client, sent } = fake(() => json({}, { status: 500 }));
    const avatar = new File([new Uint8Array([1])], "me.png", { type: "image/png" });

    await assertRejects(() =>
        client.accounts.updateCredentials({
            avatar,
            locked: false,
            fields_attributes: [{ name: "Website", value: "alice.example" }],
            source: { privacy: "unlisted", language: undefined },
        })
    );

    const form = await sent[0].formData();
    assertEquals([...form.keys()], [
        "avatar",
        "locked",
        "fields_attributes[0][name]",
        "fields_attributes[0][value]",
        "source[privacy]",
    ]);
    assertEquals(form.get("locked"), "false");
});

Deno.test("a list of files is sent under name[], and a decoration alone makes a form", async () => {
    const { client, sent } = fake(() => json({}, { status: 500 }));
    const file = (name: string) => new File([new Uint8Array([1])], name, { type: "image/png" });

    await assertRejects(() =>
        client.accounts.updateProfile({
            avatar_overlays: [file("top.png"), file("bottom.png")],
            pronouns: { en: "she/her" },
        })
    );
    await assertRejects(() => client.accounts.updateProfile({ background: file("bg.png") }));
    await assertRejects(() => client.accounts.updateProfile({ pronouns: { en: "she/her" } }));

    const form = await sent[0].formData();
    assertEquals([...form.keys()], ["avatar_overlays[]", "avatar_overlays[]", "pronouns[en]"]);
    assertEquals(
        form.getAll("avatar_overlays[]").map((value) => value instanceof File && value.name),
        ["top.png", "bottom.png"],
    );
    assertEquals([...(await sent[1].formData()).keys()], ["background"]);
    assertEquals(await sent[2].json(), { pronouns: { en: "she/her" } });
});

Deno.test("a profile change without pictures is sent as JSON", async () => {
    const { client, sent } = fake(() => json({}, { status: 500 }));

    await assertRejects(() => client.accounts.updateCredentials({ display_name: "Alice" }));

    assertEquals(sent[0].headers.get("content-type"), "application/json");
    assertEquals(await sent[0].json(), { display_name: "Alice" });
});

Deno.test("no avatar overlays are sent as JSON, for the instance to refuse", async () => {
    const { client, sent } = fake(() => json({}, { status: 500 }));
    // The type allows no empty list, but JavaScript callers can still pass one.
    const changes = JSON.parse('{ "avatar_overlays": [] }');

    await assertRejects(() => client.accounts.updateCredentials(changes));

    assertEquals(await sent[0].json(), { avatar_overlays: [] });
});

Deno.test("web app settings come with their ETag, which a save may send as If-Match", async () => {
    const { client, sent } = fake((request) =>
        json(request.method === "GET" ? { theme: "dark" } : {}, {
            headers: { etag: request.method === "GET" ? '"3"' : '"4"' },
        })
    );

    assertEquals(await client.accounts.webPreferences(), { data: { theme: "dark" }, etag: '"3"' });
    assertEquals(
        await client.accounts.saveWebPreferences({ theme: "light" }, { ifMatch: '"3"' }),
        '"4"',
    );
    await client.accounts.saveWebPreferences({});

    assertEquals(sent[1].headers.get("if-match"), '"3"');
    assertEquals(await sent[1].json(), { theme: "light" });
    assertEquals(sent[2].headers.get("if-match"), null);
});

Deno.test("saving web app settings passes the signal on", async () => {
    const { client, sent } = fake(() => json({}));

    await client.accounts.saveWebPreferences({}, { signal: AbortSignal.abort() });

    assertEquals(sent[0].signal.aborted, true);
});

Deno.test("relationships ask for each id Rails-style", async () => {
    const { client, sent } = fake(() => json([]));

    await client.accounts.relationships(["1", "2"]);

    assertEquals(new URL(sent[0].url).search, "?id%5B%5D=1&id%5B%5D=2");
});

Deno.test("a reaction's emoji is escaped in its path, custom or not", async () => {
    const { client, sent } = fake(() => json([]));

    await client.statuses.reactedBy("1", "blob@b.example");
    await client.statuses.reactedBy("1", "👍");

    assertEquals(sent.map((request) => new URL(request.url).pathname), [
        "/api/v1/statuses/1/reactions/blob%40b.example",
        "/api/v1/statuses/1/reactions/%F0%9F%91%8D",
    ]);
});

Deno.test("a list in a shape of its own gives each page's body, and its items across pages", async () => {
    const page = (groups: string[], next?: string) =>
        json(
            {
                accounts: [],
                statuses: [],
                notification_groups: groups.map((key) => ({
                    group_key: key,
                    notifications_count: 1,
                    type: "follow",
                    most_recent_notification_id: key,
                    sample_account_ids: [],
                })),
            },
            next === undefined ? {} : { headers: { link: `<${next}>; rel="next"` } },
        );
    const { client } = fake((request) =>
        new URL(request.url).searchParams.has("max_id")
            ? page(["1"])
            : page(["3", "2"], "https://social.example/api/v2/notifications?max_id=2")
    );

    const first = await client.groupedNotifications.list();
    const bodies = [];
    for await (const each of first.pages()) bodies.push(each.body.notification_groups.length);
    const keys = [];
    for await (const group of first) keys.push(group.group_key);

    assertEquals(bodies, [2, 1]);
    assertEquals(keys, ["3", "2", "1"]);
});

/** A WebSocket the instance sends `messages` on, then closes. */
const fakeSocket = (messages: readonly string[]) => {
    const socket = Object.assign(new EventTarget(), {
        onmessage: undefined as ((message: MessageEvent) => void) | undefined,
        closedWith: undefined as number | undefined,
        send: () => {},
        close: (code: number) => {
            socket.closedWith = code;
            socket.dispatchEvent(Object.assign(new Event("close"), { code, reason: "" }));
        },
    });
    queueMicrotask(() => {
        for (const data of messages) socket.onmessage?.(new MessageEvent("message", { data }));
    });

    return socket;
};

Deno.test("a stream gives events it doesn't know, and ends at a message that isn't one", async () => {
    const socket = fakeSocket([
        JSON.stringify({ stream: ["user"], event: "encrypted_message", payload: "{}" }),
        JSON.stringify({ stream: ["user"], event: "filters_changed" }),
        JSON.stringify({ stream: ["user"], event: "update", payload: "{}" }),
        JSON.stringify({ stream: ["user"], event: "delete", payload: "1" }),
    ]);
    const stream = new Stream(socket as unknown as WebSocket);

    const events: StreamEvent[] = [];
    const error = await assertRejects(async () => {
        for await (const event of stream) events.push(event);
    }, UnexpectedResponse);

    assertEquals(events, [
        { event: "unknown", stream: ["user"], name: "encrypted_message", payload: "{}" },
        { event: "filters_changed", stream: ["user"] },
    ]);
    assertEquals(error.status, 101);
    assertEquals(socket.closedWith, 1003);
});

Deno.test("posting and scheduling send an idempotency key only when given one", async () => {
    const { client, sent } = fake(() => json({ error: "No" }, { status: 422 }));
    const at = "2027-01-01T00:00:00.000Z";

    await assertRejects(() => client.statuses.post({}, { idempotencyKey: "a" }), ApiError);
    await assertRejects(() => client.statuses.schedule({}, at, { idempotencyKey: "b" }), ApiError);
    await assertRejects(() => client.statuses.post({}), ApiError);
    await assertRejects(() => client.statuses.schedule({}, at), ApiError);

    assertEquals(sent.map((request) => request.headers.get("idempotency-key")), [
        "a",
        "b",
        null,
        null,
    ]);
});

Deno.test("unread counts are given as numbers, for notifications and their groups", async () => {
    const { client, sent } = fake(() => json({ count: 3 }));

    const counts = [
        await client.notifications.unreadCount({ exclude_types: ["follow"] }),
        await client.groupedNotifications.unreadCount({ exclude_types: ["follow"] }),
    ];

    assertEquals(counts, [3, 3]);
    assertEquals(sent.map((request) => request.url), [
        "https://social.example/api/v1/notifications/unread_count?exclude_types%5B%5D=follow",
        "https://social.example/api/v2/notifications/unread_count?exclude_types%5B%5D=follow",
    ]);
});
