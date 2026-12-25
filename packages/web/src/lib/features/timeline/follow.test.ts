import { assertEquals } from "@std/assert";
import { feedOf, settle, setup, update } from "../../live/testing.ts";
import { createClient } from "../../api/mod.ts";
import { Feed } from "../../store/feed.ts";
import { Store } from "../../store/store.ts";
import { catchUpOnReturn, follow, openTimeline } from "./follow.ts";
import type { TimelineKind } from "./sources.ts";

const client = createClient("https://social.example", {
    fetch: () => Promise.resolve(Response.json([])),
});

const streams: readonly [TimelineKind, string][] = [
    [{ kind: "local" }, "public:local"],
    [{ kind: "federated" }, "public"],
    [{ kind: "tag", tag: "Cats" }, "hashtag cats"],
    [{ kind: "list", id: "5" }, "list 5"],
];

for (const [timeline, stream] of streams) {
    Deno.test(`${timeline.kind} subscribes to ${stream} and unsubscribes on cleanup`, async () => {
        const { live, store, streams } = setup();
        live.start();
        await settle();

        const stop = follow(timeline, live, store, client);
        await settle();
        stop?.();
        await settle();

        assertEquals(stop === undefined, false);
        assertEquals(streams[0]?.sent, [`subscribe ${stream}`, `unsubscribe ${stream}`]);
        live.close();
    });
}

Deno.test("home subscribes to nothing", async () => {
    const { live, store, streams } = setup();
    live.start();
    await settle();

    const stop = follow({ kind: "home" }, live, store, client);
    await settle();

    assertEquals(stop, undefined);
    assertEquals(streams[0]?.sent, []);
    live.close();
});

Deno.test("a pushed update lands in the timeline's feed", async () => {
    const { live, store, streams } = setup();
    live.start();
    await settle();
    const stop = follow({ kind: "local" }, live, store, client);
    await settle();

    streams[0]?.push(update("7", "public:local"));
    await settle();

    assertEquals(store.feed("local", () => Promise.resolve([])).incoming, ["7"]);
    stop?.();
    live.close();
});

Deno.test("catches up a non-empty feed of a timeline with its own stream", async () => {
    const { feed, queries } = await feedOf(new Store(), "local", "status");

    catchUpOnReturn({ kind: "local" }, feed);
    await settle();

    assertEquals(queries.length, 1);
});

Deno.test("doesn't catch up an empty feed", () => {
    let calls = 0;

    catchUpOnReturn({ kind: "local" }, { ids: [], catchUp: () => (calls++, Promise.resolve()) });

    assertEquals(calls, 0);
});

Deno.test("doesn't catch up home", async () => {
    const { feed, queries } = await feedOf(new Store(), "home", "status");

    catchUpOnReturn({ kind: "home" }, feed);
    await settle();

    assertEquals(queries, []);
});

/** What opening `timeline` asks of a feed. */
const opening = (
    timeline: TimelineKind,
    { ids = ["1"], settled = true, back = false } = {},
): string[] => {
    const asked: string[] = [];
    openTimeline(timeline, {
        ids,
        settled,
        error: undefined,
        markStale: () => asked.push("markStale"),
        catchUp: () => (asked.push("catchUp"), Promise.resolve()),
        loadNewest: () => (asked.push("loadNewest"), Promise.resolve()),
    }, back);

    return asked;
};

const list: TimelineKind = { kind: "list", id: "5" };

Deno.test("a list opened afresh replaces the posts it had", () => {
    assertEquals(opening(list), ["loadNewest"]);
});

Deno.test("a list returned to in the history only catches up", () => {
    assertEquals(opening(list, { back: true }), ["catchUp"]);
});

Deno.test("a list with no posts, or never loaded, is left to the list of posts", () => {
    assertEquals(opening(list, { ids: [] }), []);
    assertEquals(opening(list, { settled: false }), []);
});

/** A settled feed of one post, whose later loads `load` answers. */
const loadedList = async (load: () => Promise<readonly string[]>) => {
    let first = true;
    const feed = new Feed("status", () => {
        if (!first) return load();

        first = false;
        return Promise.resolve(["1"]);
    }, () => {});
    await feed.loadNewest();

    return feed;
};

Deno.test("a list that fails to load afresh is stale, so it is loaded from the newest again", async () => {
    const feed = await loadedList(() => Promise.reject(new Error("offline")));

    openTimeline(list, feed, false);
    await settle();

    assertEquals([feed.stale, feed.error, feed.ids], [true, "offline", ["1"]]);
});

Deno.test("a list that loads afresh isn't stale", async () => {
    const feed = await loadedList(() => Promise.resolve(["2", "1"]));

    openTimeline(list, feed, false);
    await settle();

    assertEquals([feed.stale, feed.ids], [false, ["2", "1"]]);
});

Deno.test("a list loading an older page is opened from the newest all the same", async () => {
    const older = Promise.withResolvers<readonly string[]>();
    const answers = [older.promise, Promise.resolve(["2", "1"])];
    const feed = await loadedList(() => answers.shift() ?? Promise.resolve([]));
    const paging = feed.loadOlder();

    openTimeline(list, feed, false);
    await settle();
    older.resolve(["0"]);
    await paging;

    assertEquals([feed.ids, feed.loading], [["2", "1"], false]);
});

Deno.test("other timelines catch up however they open, and home not at all", () => {
    assertEquals(opening({ kind: "local" }), ["catchUp"]);
    assertEquals(opening({ kind: "local" }, { back: true }), ["catchUp"]);
    assertEquals(opening({ kind: "home" }), []);
});
