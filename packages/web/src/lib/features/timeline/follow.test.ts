import { assertEquals } from "@std/assert";
import { feedOf, settle, setup, update } from "../../live/testing.ts";
import { createClient } from "../../api/mod.ts";
import { Store } from "../../store/store.ts";
import { catchUpOnReturn, follow } from "./follow.ts";
import type { TimelineKind } from "./sources.ts";

const client = createClient("https://social.example", {
    fetch: () => Promise.resolve(Response.json([])),
});

const streams: readonly [TimelineKind, string][] = [
    [{ kind: "local" }, "public:local"],
    [{ kind: "federated" }, "public"],
    [{ kind: "tag", tag: "Cats" }, "hashtag cats"],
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
