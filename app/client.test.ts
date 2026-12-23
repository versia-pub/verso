import { assert, assertEquals, assertRejects } from "@std/assert";
import { ApiError, Client, createPkce, type Stream, type StreamEvent } from "@versia/client-api";
import { encode } from "fast-png";
import { createLocalAccount } from "./accounts/testing.ts";
import { removeAnnouncement } from "./announcements/announcements.ts";
import { announce } from "./announcements/testing.ts";
import { oidcProvider } from "./auth/oidc.ts";
import { formTokenIn, tokenFor } from "./auth/testing.ts";
import { queues } from "./queues.ts";
import { drain } from "./jobs/worker.ts";
import { fakeClock } from "./kernel/clock.ts";
import { fakeTransport } from "./testing/fake_transport.ts";
import type { IssuerConfig } from "./kernel/identity.ts";
import { createTestApp } from "./testing/app.ts";
import { createTestContext } from "./testing/context.ts";
import { createFakeIdentityProvider } from "./testing/fake_idp.ts";
import { routes } from "./routes.ts";

const issuer: IssuerConfig = {
    name: "Example ID",
    url: "https://idp.test",
    client_id: "verso",
    client_secret: "s3cret",
    username_claim: "preferred_username",
    scopes: [],
    registration: "open",
    roles: [],
};

/** Verso, with every route, and `@versia/client-api`'s client for it, as nobody. */
const open = async () => {
    const clock = fakeClock();
    const idp = await createFakeIdentityProvider({
        client: { id: "verso", secret: "s3cret" },
        clock,
    });
    const transport = fakeTransport({ "idp.test": idp.app.fetch });
    const test = await createTestContext({
        clock,
        transport,
        identityProviders: { [issuer.url]: oidcProvider(issuer, { transport, clock }) },
    });
    const verso = createTestApp(test.ctx, routes(test.ctx.settings));
    const client = new Client("https://social.example", {
        fetch: async (input, init) => await verso.request(new Request(input, init)),
    });

    /** A browser that sends Verso's requests to Verso and the rest to the network, with cookies. */
    let cookie = "";
    const browse = async (url: URL | string, init: RequestInit = {}) => {
        const headers = new Headers(init.headers);
        if (cookie) headers.set("cookie", cookie);

        const request = new Request(url, { ...init, headers });
        const response = new URL(url).host === "social.example"
            ? await verso.request(request)
            : await transport(request);

        const set = /(__Host-oauth_flow=[^;]*)/.exec(response.headers.get("set-cookie") ?? "")?.[1];
        if (set !== undefined) cookie = set;

        return response;
    };

    /** The client, as `accountId`. */
    const as = async (accountId: string) =>
        client.withToken(await tokenFor(test.ctx, await createLocalAccount(test.ctx, accountId)));

    /** Verso, served on a port of its own, for WebSockets, until disposed. */
    const listen = () => {
        const server = Deno.serve(
            { hostname: "127.0.0.1", port: 0, onListen: () => {} },
            (request) => verso.request(request),
        );

        return Object.assign(server, {
            url: `http://127.0.0.1:${server.addr.port}`,
            [Symbol.asyncDispose]: () => server.shutdown(),
        });
    };

    return { ...test, idp, client, browse, as, listen };
};

const locationOf = (response: Response) => response.headers.get("location") ?? "";

/** A `width`×`height` PNG, entirely red. */
const png = (width: number, height: number) =>
    new Uint8Array(encode({
        width,
        height,
        data: new Uint8Array(width * height * 4).map((_, i) => [200, 30, 30, 255][i % 4]),
        channels: 4,
    }));

for (const method of ["client_secret_post", "none"] as const) {
    const kind = method === "none" ? "a public app" : "an app";

    Deno.test(`${kind} registers, logs a user in with PKCE, acts as them, and revokes`, async () => {
        await using test = await open();
        test.idp.login = { sub: "u1", preferred_username: "alice" };

        const app = await test.client.oauth.registerApp({
            client_name: "Phanpy",
            redirect_uris: ["https://phanpy.example/back"],
            scopes: ["read", "write"],
            token_endpoint_auth_method: method,
        });
        const pkce = await createPkce();
        const authorize = test.client.oauth.authorizationUrl({
            client_id: app.client_id,
            redirect_uri: "https://phanpy.example/back",
            scopes: ["read", "write"],
            state: "xyz",
            code_challenge: pkce.challenge,
        });

        // The browser goes to the issuer, back to Verso, to the consent page, and allows the app.
        const toIssuer = await test.browse(authorize);
        const fromIssuer = await test.browse(locationOf(toIssuer));
        const toConsent = await test.browse(locationOf(fromIssuer));
        const consent = await (await test.browse(locationOf(toConsent))).text();
        const allowed = await test.browse("https://social.example/oauth/consent", {
            method: "POST",
            body: new URLSearchParams({ decision: "allow", form_token: formTokenIn(consent) }),
        });
        const back = new URL(locationOf(allowed));
        assertEquals(back.searchParams.get("state"), "xyz");

        const credentials = { client_id: app.client_id, client_secret: app.client_secret };
        const token = await test.client.oauth.exchangeCode(credentials, {
            code: back.searchParams.get("code") ?? "",
            redirect_uri: "https://phanpy.example/back",
            code_verifier: pkce.verifier,
        });
        const alice = test.client.withToken(token.access_token);

        assertEquals(token.scope, "read write");
        assertEquals((await alice.oauth.verifyApp()).name, "Phanpy");
        assertEquals((await alice.accounts.verifyCredentials()).username, "alice");

        await test.client.oauth.revoke(credentials, token.access_token);
        const error = await assertRejects(() => alice.accounts.verifyCredentials(), ApiError);
        assertEquals(error.status, 401);
    });
}

Deno.test("an app gets a token for itself, which acts for no user", async () => {
    await using test = await open();

    const metadata = await test.client.oauth.metadata();
    const app = await test.client.oauth.registerApp({
        client_name: "Bot",
        redirect_uris: ["urn:ietf:wg:oauth:2.0:oob"],
    });
    const token = await test.client.oauth.appToken(app, ["read"]);
    const bot = test.client.withToken(token.access_token);

    assertEquals(metadata.token_endpoint, "https://social.example/oauth/token");
    assertEquals((await bot.oauth.verifyApp()).name, "Bot");
    assertEquals(
        (await assertRejects(() => bot.accounts.verifyCredentials(), ApiError)).status,
        422,
    );
});

Deno.test("an account's statuses come a page at a time, and iterate across pages", async () => {
    await using test = await open();
    const alice = await test.as("alice");
    for (const text of ["one", "two", "three"]) await alice.statuses.post({ status: text });
    const { id } = await test.client.accounts.lookup("alice");

    const first = await test.client.accounts.statuses(id, { limit: 2 });
    const all = [];
    for await (const status of first) all.push(status.content);

    assertEquals(first.items.length, 2);
    assertEquals(all, ["<p>three</p>", "<p>two</p>", "<p>one</p>"]);
    assertEquals((await test.client.accounts.get(id)).acct, "alice");
});

Deno.test("a user uploads a picture, describes it, and attaches it once processed", async () => {
    await using test = await open();
    const alice = await test.as("alice");

    const file = new File([png(8, 8)], "red.png", { type: "image/png" });
    const uploaded = await alice.media.upload({ file, description: "Red", focus: "0.5,0" });
    assertEquals(uploaded.url, null);

    await drain(test.ctx, queues);
    const processed = await alice.media.get(uploaded.id);
    const described = await alice.media.update(uploaded.id, { description: "A red square" });
    const posted = await alice.statuses.post({ media_ids: [uploaded.id] });

    assert(processed.url !== null);
    assertEquals(described.description, "A red square");
    assertEquals(posted.media_attachments.map((media) => media.id), [uploaded.id]);
});

Deno.test("a user changes their profile as JSON, or as a form with a picture", async () => {
    await using test = await open();
    const alice = await test.as("alice");

    const named = await alice.accounts.updateCredentials({
        display_name: "Alice",
        locked: true,
        fields_attributes: [{ name: "Website", value: "alice.example" }],
        source: { privacy: "unlisted", language: "en" },
    });
    const pictured = await alice.accounts.updateCredentials({
        avatar: new File([png(8, 8)], "me.png", { type: "image/png" }),
        avatar_description: "Me",
        fields_attributes: [{ name: "Pronouns", value: "she/her" }],
        source: { sensitive: true },
    });
    await drain(test.ctx, queues);
    const processed = await alice.accounts.verifyCredentials();
    const removed = await alice.accounts.deleteAvatar();

    assertEquals([named.display_name, named.locked], ["Alice", true]);
    assertEquals([named.source.privacy, named.source.language], ["unlisted", "en"]);
    const preferences = await alice.accounts.preferences();
    assertEquals(
        [preferences["posting:default:visibility"], preferences["posting:default:language"]],
        ["unlisted", "en"],
    );
    assertEquals(pictured.fields.map((field) => field.name), ["Pronouns"]);
    assertEquals([pictured.avatar_description, pictured.source.sensitive], ["Me", true]);
    assert(processed.avatar !== named.avatar);
    assertEquals(removed.avatar, named.avatar);
    assertEquals((await alice.accounts.deleteHeader()).header, named.header);
});

Deno.test("a user sets their profile's text and decorations, and removes them", async () => {
    await using test = await open();
    const alice = await test.as("alice");
    const image = (name: string) => new File([png(8, 8)], name, { type: "image/png" });

    const set = await alice.accounts.updateProfile({
        pronouns: { en: "she/her" },
        birthday: "--02-29",
        location: "Paris",
        timezone: "america/new_york",
        avatar_overlays: [image("a.png"), image("b.png")],
        background: image("c.png"),
    });
    await drain(test.ctx, queues);
    const shown = await alice.accounts.verifyCredentials();
    const removed = await alice.accounts.deleteAvatarOverlays();
    await alice.accounts.deleteBackground();
    await alice.accounts.deleteAvatarMask();
    const unsounded = await alice.accounts.deleteAudio();

    assertEquals(
        [set.pronouns, set.birthday, set.location, set.timezone],
        [{ en: "she/her" }, "--02-29", "Paris", "America/New_York"],
    );
    assertEquals(shown.avatar_overlays.length, 2);
    assert(typeof shown.background === "string");
    assertEquals([removed.avatar_overlays, unsounded.background], [[], null]);
});

/** The next `count` events of `stream`, by what each says. */
const next = async (stream: Stream, count: number) => {
    const events: string[] = [];
    if (count === 0) return events;

    for await (const event of stream) {
        events.push(describe(event));
        if (events.length === count) break;
    }

    return events;
};

const describe = (event: StreamEvent) => {
    switch (event.event) {
        case "update":
        case "status.update":
            return `${event.stream.join(",")} ${event.event} ${event.status.id}`;
        case "delete":
            return `${event.stream.join(",")} delete ${event.id}`;
        case "notification":
            return `${event.stream.join(",")} notification ${event.notification.type}`;
        case "filters_changed":
            return `${event.stream.join(",")} filters_changed`;
        case "notifications_merged":
            return `${event.stream.join(",")} notifications_merged`;
        case "conversation":
            return `${event.stream.join(",")} conversation ${event.conversation.last_status?.id}`;
        case "announcement":
            return `${event.stream.join(",")} announcement ${event.announcement.content}`;
        case "announcement.delete":
            return `${event.stream.join(",")} announcement.delete ${event.id}`;
        case "announcement.reaction":
            return `${
                event.stream.join(",")
            } announcement.reaction ${event.reaction.name} ${event.reaction.count}`;
        case "unknown":
            return `${event.stream.join(",")} ${event.name}`;
        case "error":
            return `error ${event.status} ${event.error}`;
    }
};

Deno.test("a user streams statuses, notifications, filter changes and announcements as they happen", async () => {
    await using test = await open();
    await using server = test.listen();
    const alice = await test.as("alice");
    const bob = await test.as("bob");
    const { id: aliceId } = await test.client.accounts.lookup("alice");

    await using stream = await alice.streaming.connect({
        url: server.url,
        subscribe: [{ stream: "user" }, { stream: "hashtag", tag: "Cats" }],
    });
    stream.subscribe({ stream: "hashtag" });
    assertEquals(await next(stream, 1), ["error 400 Missing tag name parameter"]);

    const posted = await alice.statuses.post({ status: "Hi #cats" });
    assertEquals((await next(stream, 2)).sort(), [
        `hashtag,Cats update ${posted.id}`,
        `user update ${posted.id}`,
    ]);

    stream.unsubscribe({ stream: "hashtag", tag: "cats" });
    await alice.statuses.edit(posted.id, { status: "Hi again" });
    assertEquals(await next(stream, 1), [`user status.update ${posted.id}`]);
    await alice.statuses.delete(posted.id);
    assertEquals(await next(stream, 1), [`user delete ${posted.id}`]);

    await bob.accounts.follow(aliceId);
    await drain(test.ctx, queues);
    assertEquals(await next(stream, 1), ["user notification follow"]);
    await alice.filters.create({ title: "Pets", context: ["home"] });
    assertEquals(await next(stream, 1), ["user filters_changed"]);
    const announced = await announce(test.ctx, "Hi");
    assertEquals(await next(stream, 1), ["user announcement <p>Hi</p>"]);
    await alice.announcements.react(announced.id, "👍");
    assertEquals(await next(stream, 1), ["user announcement.reaction 👍 1"]);
    await alice.announcements.unreact(announced.id, "👍");
    assertEquals(await next(stream, 1), ["user announcement.reaction 👍 0"]);
    await removeAnnouncement(test.ctx, announced.id);
    assertEquals(await next(stream, 1), [`user announcement.delete ${announced.id}`]);

    assertEquals((await stream.close()).code, 1000);
    assertEquals(await next(stream, 0), []);
});

Deno.test("a user streams the statuses of one of their lists", async () => {
    await using test = await open();
    await using server = test.listen();
    const alice = await test.as("alice");
    const bob = await test.as("bob");
    const { id: bobId } = await test.client.accounts.lookup("bob");
    await alice.accounts.follow(bobId);
    const list = await alice.lists.create({ title: "Friends" });
    await alice.lists.addAccounts(list.id, [bobId]);

    // A ws: URL, as the instance gives it, stays ws:.
    await using stream = await alice.streaming.connect({
        url: server.url.replace(/^http/, "ws"),
        subscribe: [{ stream: "list", list: list.id }],
    });
    stream.subscribe({ stream: "list", list: "missing" });
    assertEquals(await next(stream, 1), ["error 401 Not authorized to stream this list"]);

    const posted = await bob.statuses.post({ status: "Hi" });
    assertEquals(await next(stream, 1), [`list,${list.id} update ${posted.id}`]);
});

Deno.test("a user streams their direct conversations as they change", async () => {
    await using test = await open();
    await using server = test.listen();
    const alice = await test.as("alice");
    const bob = await test.as("bob");

    const { id: bobId } = await test.client.accounts.lookup("bob");
    await alice.accounts.follow(bobId);

    await using stream = await alice.streaming.connect({
        url: server.url,
        subscribe: [{ stream: "direct" }],
    });
    // Once its error is back, the subscription before it has been handled.
    stream.subscribe({ stream: "list" });
    assertEquals(await next(stream, 1), ["error 400 Missing list name parameter"]);

    const posted = await bob.statuses.post({ status: "@alice Hi", visibility: "direct" });
    assertEquals(await next(stream, 1), [`direct conversation ${posted.id}`]);

    const [conversation] = (await alice.conversations.list()).items;
    await alice.conversations.read(conversation.id);
    assertEquals(await next(stream, 1), [`direct conversation ${posted.id}`]);
});

Deno.test("a user accepts one account's filtered mentions and dismisses another's", async () => {
    await using test = await open();
    await using server = test.listen();
    const alice = await test.as("alice");
    const bob = await test.as("bob");
    const carol = await test.as("carol");
    const { id: bobId } = await test.client.accounts.lookup("bob");

    await using stream = await alice.streaming.connect({
        url: server.url,
        subscribe: [{ stream: "user:notification" }],
    });
    stream.subscribe({ stream: "list" });
    assertEquals(await next(stream, 1), ["error 400 Missing list name parameter"]);

    const posted = await bob.statuses.post({ status: "@alice Hi", visibility: "direct" });
    await carol.statuses.post({ status: "@alice Hi", visibility: "direct" });
    const [fromCarol, fromBob] = (await alice.notifications.requests()).items;
    assertEquals([fromBob.account.id, fromBob.notifications_count], [bobId, "1"]);
    assertEquals((await alice.notifications.request(fromBob.id)).last_status?.id, posted.id);

    await alice.notifications.acceptRequest(fromBob.id);
    assertEquals(await next(stream, 1), ["user:notification notifications_merged"]);
    assertEquals(await alice.notifications.requestsMerged(), true);
    assertEquals((await alice.notifications.list()).items.map((n) => n.status?.id), [posted.id]);
    assertEquals((await alice.conversations.list()).items[0].last_status?.id, posted.id);

    await alice.notifications.dismissRequests([fromCarol.id]);
    assertEquals((await alice.notifications.requests()).items, []);
    const again = await bob.statuses.post({ status: "@alice Again", visibility: "direct" });
    assertEquals((await alice.notifications.list()).items[0].status?.id, again.id);
});

Deno.test("a stream without a user's token doesn't open", async () => {
    await using test = await open();
    await using server = test.listen();

    await assertRejects(() => test.client.streaming.connect({ url: server.url }));
});
