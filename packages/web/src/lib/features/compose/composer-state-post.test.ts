import { assertEquals } from "@std/assert";
import type { ScheduledStatus } from "../../api/mod.ts";
import { mediaAttachment, status } from "../../api/testing.ts";
import { memoryStore, type Reply } from "../../session/testing.ts";
import { draftMedia } from "./attachments.ts";
import { emptyDraft, listDrafts, saveDraft } from "./drafts.ts";
import {
    alice,
    bob,
    composer,
    gate,
    minutesAhead,
    type Route,
    saveFor,
    type TestComposer,
} from "./testing.ts";

const statuses = "POST /api/v1/statuses";
const refused: Route = { status: 500, body: { error: "Nope" } };
const retryToast = "Couldn't post. Try again from Home.";

const scheduledStatus = (scheduledAt: string): ScheduledStatus => ({
    id: "s1",
    scheduled_at: scheduledAt,
    params: {
        text: "Hi",
        poll: null,
        media_ids: null,
        sensitive: null,
        spoiler_text: null,
        visibility: null,
        in_reply_to_id: null,
        language: null,
        scheduled_at: null,
        idempotency: null,
        with_rate_limit: false,
    },
    media_attachments: [],
});

/** Runs `run` with another account's media files answering `status`. */
const withFiles = async <T>(status: number, run: () => Promise<T>): Promise<T> => {
    const original = globalThis.fetch;
    globalThis.fetch = () => Promise.resolve(new Response("x", { status }));

    try {
        return await run();
    } finally {
        globalThis.fetch = original;
    }
};

/** Gives the page the origin `origin` until it is disposed of. */
const pageAt = (origin: string): Disposable => {
    const before = Object.getOwnPropertyDescriptor(globalThis, "location");
    Object.defineProperty(globalThis, "location", { value: { origin }, configurable: true });

    return {
        [Symbol.dispose]: (): void => {
            if (before === undefined) Reflect.deleteProperty(globalThis, "location");
            else Object.defineProperty(globalThis, "location", before);
        },
    };
};

const bobsMedia = (id: string) =>
    draftMedia(
        mediaAttachment({ id, url: `https://other.example/${id}.png`, description: "A photo" }),
        "2",
    );

/** A store that reads but can't be written to, as a full one. */
const fullStore = (): ReturnType<typeof memoryStore> => ({
    ...memoryStore(),
    setItem: (): never => {
        throw new Error("full");
    },
});

/** The drafts of alice, as their ids and text. */
const saved = (c: TestComposer): [string, string][] =>
    listDrafts(c.store, "1").map(({ id, text }) => [id, text]);

Deno.test("a time that is too soon is said so and nothing is posted", async () => {
    using c = await composer({ routes: { [statuses]: { body: status() } } });
    c.state.change({ text: "Hi", scheduledAt: minutesAhead(1) });

    await c.post();

    assertEquals(c.messages(), ["Pick a time at least 5 minutes from now."]);
    assertEquals([c.seen, c.posted, c.sent()], [[], [], 0]);
});

Deno.test("media without descriptions is asked about once, and posts the next time", async () => {
    using c = await composer({
        routes: {
            [statuses]: { body: status({ id: "11" }) },
            "PUT /api/v1/media/m1": { body: mediaAttachment() },
        },
    });
    c.state.change({
        text: "Hi",
        media: [draftMedia(mediaAttachment({ description: null }), "1")],
    });

    await c.post();

    assertEquals([c.state.askAlt, c.seen, c.sent()], [true, [], 0]);

    await c.post();

    assertEquals([c.state.askAlt, c.sent()], [false, 1]);
    assertEquals(c.posted.map(({ status }) => status.id), ["11"]);
});

Deno.test("the draft is kept under a new id, which is its key, while it is sent", async () => {
    const held = gate<Reply>();
    using c = await composer({ routes: { [statuses]: () => held.promise } });
    c.state.change({ text: "Hi" });
    c.state.flush();

    c.state.post();

    const [row] = c.outbox.of("1");
    assertEquals(c.sent(), 1);
    assertEquals([row?.status.id, row?.saved, row?.scheduled], [`pending:${row?.id}`, true, false]);
    assertEquals(saved(c), [[row?.id ?? "", "Hi"]]);
    held.open({ body: status() });
    await c.settled();
});

Deno.test("a post that is taken says who posted it and removes the saved draft", async () => {
    const reply = status({ id: "12" });
    using c = await composer({
        target: { replyTo: status({ id: "5" }) },
        routes: { [statuses]: { body: reply } },
    });
    c.state.change({ text: "Hi", sensitive: true });
    c.state.flush();

    await c.post();

    assertEquals(c.posted, [{ status: reply, accountId: "1" }]);
    assertEquals([saved(c), c.outbox.of("1"), c.messages()], [[], [], []]);
});

// The outbox reports the status in the step that lets go of the post.
Deno.test("the draft is gone before the outbox lets go of it, so it never shows in Drafts", async () => {
    using c = await composer({ routes: { [statuses]: { body: status() } } });
    c.state.change({ text: "Hi" });

    await c.post();

    assertEquals(c.left, [0]);
});

Deno.test("a composer opened while a post is sent starts afresh and can't overwrite it", async () => {
    const held = gate<Reply>();
    const store = memoryStore();
    using first = await composer({ store, routes: { [statuses]: () => held.promise } });
    first.state.change({ text: "First" });
    first.state.post();

    using second = await composer({ store });
    second.state.change({ text: "Second" });
    second.state.flush();

    assertEquals(listDrafts(store, "1").map(({ text }) => text).sort(), ["First", "Second"]);
    held.open({ body: status() });
    await first.settled();
    assertEquals(listDrafts(store, "1").map(({ text }) => text), ["Second"]);
});

Deno.test("a post that fails stays in the outbox and in storage, with its reason", async () => {
    using c = await composer({ routes: { [statuses]: refused } });
    c.state.change({ text: "Hi" });

    await c.post();

    const [row] = c.outbox.of("1");
    assertEquals([row?.state, row?.reason], ["failed", "Nope"]);
    assertEquals(c.messages(), [retryToast]);
    assertEquals(saved(c), [[row?.id ?? "", "Hi"]]);
    assertEquals([c.posted, c.texts], [[], []]);
});

Deno.test("a draft with a time is scheduled, not posted", async () => {
    const at = minutesAhead(60);
    using c = await composer({ routes: { [statuses]: { body: scheduledStatus(at) } } });
    c.state.change({ text: "Hi", scheduledAt: at });

    await c.post();

    assertEquals(c.messages(), ["Scheduled your post."]);
    assertEquals([c.posted, saved(c)], [[], []]);
});

Deno.test("destroying the composer doesn't stop the post", async () => {
    const held = gate<Reply>();
    using c = await composer({ routes: { [statuses]: () => held.promise } });
    c.state.change({ text: "Hi" });

    c.state.post();
    c.state.destroy();
    held.open({ body: status() });
    await c.settled();

    assertEquals(c.posted.length, 1);
    assertEquals(saved(c), []);
});

Deno.test("a draft that can't be saved is said so and still posted", async () => {
    using c = await composer({
        store: fullStore(),
        routes: { [statuses]: { body: status() } },
    });
    c.state.change({ text: "Hi" });

    await c.post();

    assertEquals(c.messages(), ["Couldn't keep your draft on this device."]);
    assertEquals(c.posted.length, 1);
});

Deno.test("the old copy of a draft that couldn't be saved again goes once it is posted", async () => {
    const store = memoryStore();
    let full = false;
    using c = await composer({
        store: {
            ...store,
            setItem: (key, value) => {
                if (full) throw new Error("full");
                store.setItem(key, value);
            },
        },
        routes: { [statuses]: { body: status() } },
    });
    c.state.change({ text: "Hi" });
    c.state.flush();

    full = true;
    c.state.post();
    full = false;
    await c.settled();

    assertEquals([c.posted.length, saved(c)], [1, []]);
});

Deno.test("an unsaved scheduled post that fails can be edited from the draft in memory", async () => {
    using c = await composer({ store: fullStore(), routes: { [statuses]: refused } });
    c.state.change({ text: "Hi", scheduledAt: minutesAhead(60) });
    await c.post();
    const [row] = c.outbox.of("1");

    c.outbox.edit(row?.id ?? "");

    assertEquals([row?.state, row?.saved], ["failed", false]);
    assertEquals(c.opened.map(({ draftId, draft }) => [draftId, draft?.text]), [[row?.id, "Hi"]]);
});

Deno.test("media that can't be moved is left out, said so and gone from the saved draft", async () => {
    using c = await composer({ routes: { [statuses]: refused } });
    c.state.change({ text: "Hi", media: [bobsMedia("a"), bobsMedia("b")] });

    await withFiles(404, () => c.post());

    assertEquals(c.messages(), [
        "2 attachments couldn't be moved to this account and were left out.",
        retryToast,
    ]);
    assertEquals(listDrafts(c.store, "1").map(({ media }) => media), [[]]);
    assertEquals(c.outbox.of("1")[0]?.status.media_attachments, []);
});

Deno.test("moved media is in the saved draft, the preview and what Edit opens", async () => {
    const held = gate<Reply>();
    using c = await composer({
        routes: {
            "POST /api/v2/media": { body: mediaAttachment({ id: "n1" }) },
            "PUT /api/v1/media/n1": { body: mediaAttachment({ id: "n1" }) },
            [statuses]: () => held.promise,
        },
    });
    c.state.change({ text: "Hi", media: [bobsMedia("a")] });

    await withFiles(200, async () => {
        c.state.post();
        while (!c.seen.some(({ path }) => path === "/api/v1/statuses")) {
            await new Promise((resolve) => setTimeout(resolve, 0));
        }
    });

    const [row] = c.outbox.of("1");
    const ids = (media: readonly { id: string }[] = []) => media.map(({ id }) => id);
    assertEquals(ids(row?.status.media_attachments), ["n1"]);
    assertEquals(ids(row?.target.draft?.media), ["n1"]);
    assertEquals(ids(listDrafts(c.store, "1")[0]?.media), ["n1"]);
    held.open({ status: 500 });
    await c.settled();
});

Deno.test("media moved for an account that signed out meanwhile saves nothing", async () => {
    const held = gate<Reply>();
    using c = await composer({
        accounts: [alice, bob],
        routes: {
            "POST /api/v2/media": () => held.promise,
            "PUT /api/v1/media/n1": { body: mediaAttachment({ id: "n1" }) },
            [statuses]: refused,
        },
    });
    c.state.change({ text: "Hi", media: [bobsMedia("a")] });

    await withFiles(200, async () => {
        c.state.post();
        // Revoking the token fails here, after the account is forgotten.
        await c.session.logout("1").catch(() => {});
        held.open({ body: mediaAttachment({ id: "n1" }) });
        await c.settled();
    });

    assertEquals(listDrafts(c.store, "1").map(({ media }) => media[0]?.id), ["a"]);
    assertEquals(c.messages(), []);
});

Deno.test("media added after the ask is asked about again on the next post", async () => {
    using c = await composer({
        routes: {
            "POST /api/v2/media": { body: mediaAttachment({ id: "m2", description: null }) },
        },
    });
    c.state.change({
        text: "Hi",
        media: [draftMedia(mediaAttachment({ description: null }), "1")],
    });
    await c.post();
    c.state.dismissAltAsk();

    await c.state.addFiles([new File([new Uint8Array(1)], "a.png", { type: "image/png" })]);
    await c.post();

    assertEquals(c.state.askAlt, true);
    assertEquals(c.seen.map(({ path }) => path), ["/api/v2/media"]);
});

Deno.test("the preview shows the custom emoji the composer has loaded", async () => {
    const held = gate<Reply>();
    using c = await composer({
        routes: {
            "GET /api/v1/custom_emojis": {
                body: [{
                    shortcode: "blob",
                    url: "https://social.example/blob.png",
                    static_url: "https://social.example/blob.png",
                    visible_in_picker: true,
                    category: null,
                }],
            },
            [statuses]: () => held.promise,
        },
    });
    await c.state.emoji.catalog?.search("blob");
    c.state.change({ text: "Hi :blob:" });

    c.state.post();

    assertEquals(c.outbox.of("1")[0]?.status.emojis.map(({ shortcode }) => shortcode), ["blob"]);
    held.open({ status: 500 });
    await c.settled();
});

/** A store with room for what it holds but no more. */
const packedStore = (): ReturnType<typeof memoryStore> => {
    const store = memoryStore();
    const { setItem } = store;

    return {
        ...store,
        setItem: (key, value) => {
            if (value.length > (store.getItem(key)?.length ?? Infinity)) throw new Error("Full");
            setItem(key, value);
        },
    };
};

Deno.test("full storage keeps the stored draft until the post is taken", async () => {
    const held = gate<Reply>();
    const store = packedStore();
    using c = await composer({ store, routes: { [statuses]: () => held.promise } });
    c.state.change({ text: "Hi" });
    c.state.flush();

    c.state.post();
    const whileSent = saved(c);
    held.open({ body: status() });
    await c.settled();

    assertEquals([whileSent, saved(c)], [[["new", "Hi"]], []]);
});

Deno.test("a stored draft rewritten while the post is sent is kept", async () => {
    const held = gate<Reply>();
    const store = packedStore();
    using c = await composer({ store, routes: { [statuses]: () => held.promise } });
    c.state.change({ text: "Hi" });
    c.state.flush();

    c.state.post();
    const later = () => new Date(Date.now() + 1000);
    saveDraft(store, "1", { ...emptyDraft("public"), id: "new", text: "Yo" }, later);
    held.open({ body: status() });
    await c.settled();

    assertEquals(saved(c), [["new", "Yo"]]);
});

Deno.test("a draft first saved once its media was moved is removed when the post is taken", async () => {
    const store = memoryStore();
    let writes = 0;
    using c = await composer({
        store: {
            ...store,
            setItem: (key, value) => {
                if (writes++ === 0) throw new Error("Full");
                store.setItem(key, value);
            },
        },
        routes: {
            "POST /api/v2/media": { body: mediaAttachment({ id: "n1" }) },
            "PUT /api/v1/media/n1": { body: mediaAttachment({ id: "n1" }) },
            [statuses]: { body: status() },
        },
    });
    c.state.change({ text: "Hi", media: [bobsMedia("a")] });

    await withFiles(200, () => c.post());

    assertEquals([writes > 1, c.posted.length, saved(c)], [true, 1, []]);
});

Deno.test("the preview of another account's post is by that account", async () => {
    // The client of an account that isn't current is made for the page's own origin.
    using _ = pageAt("https://social.example");
    using c = await composer({ accounts: [alice, bob] });
    c.state.switchAccount("2");
    c.state.change({ text: "Hi" });

    const [row] = await withFiles(500, async () => {
        c.state.post();
        const rows = c.outbox.of("2");
        await c.settled();

        return rows;
    });

    assertEquals([row?.status.account.id, row?.status.account.acct], ["2", bob.acct]);
});

Deno.test("posting drops no other draft when there are as many as are kept", async () => {
    using c = await composer({ routes: { [statuses]: refused } });
    for (let i = 0; i < 49; i++) saveFor(c.store, "1", { id: `d${i}`, text: `${i}` });
    c.state.change({ text: "Hi" });
    c.state.flush();

    await c.post();

    assertEquals(saved(c).length, 50);
});

Deno.test("a quote with no comment stays as a row, since Drafts doesn't list it", async () => {
    using c = await composer({
        target: { quoteOf: status({ id: "7" }) },
        routes: { [statuses]: refused },
    });
    c.state.change({ scheduledAt: minutesAhead(60) });

    await c.post();

    assertEquals(c.outbox.of("1").map(({ state, saved }) => [state, saved]), [["failed", false]]);
});
