import { assertEquals } from "@std/assert";
import type { PageQuery } from "../api/mod.ts";
import { feedOf } from "./feed-testing.ts";

/** A load whose requests wait, to be answered or failed in the order they were made. */
const gatedLoad = () => {
    const queries: PageQuery[] = [];
    const waiting: PromiseWithResolvers<readonly string[]>[] = [];
    const load = (query: PageQuery): Promise<readonly string[]> => {
        const request = Promise.withResolvers<readonly string[]>();
        queries.push(query);
        waiting.push(request);

        return request.promise;
    };
    const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

    return {
        load,
        queries,
        answer: async (page: readonly string[]): Promise<void> => {
            waiting.shift()?.resolve(page);
            await flush();
        },
        fail: async (): Promise<void> => {
            waiting.shift()?.reject(new Error("down"));
            await flush();
        },
    };
};

/** A feed seeded with `ids`, over a gated load. */
const seeded = (ids: readonly string[] = ["2", "1"]) => {
    const gate = gatedLoad();
    const { feed, calls } = feedOf(gate.load);
    feed.seed(ids);

    return { ...gate, feed, calls };
};

Deno.test("seeding an empty feed shows the saved ids once each, settled and cached", () => {
    const { feed, calls } = seeded(["2", "2", "1"]);

    assertEquals(feed.ids, ["2", "1"]);
    assertEquals([feed.settled, feed.cached, feed.done, calls.changed], [true, true, false, 1]);
});

Deno.test("seeding nothing leaves the feed settled and empty", () => {
    const { feed } = seeded([]);

    assertEquals([feed.ids, feed.settled, feed.cached], [[], true, true]);
});

Deno.test("a feed with ids can't be seeded", () => {
    const { feed } = feedOf(gatedLoad().load);
    feed.prepend("3");

    feed.seed(["2", "1"]);

    assertEquals([feed.seedable, feed.ids, feed.cached], [false, ["3"], false]);
});

Deno.test("a loaded feed that is empty can't be seeded", async () => {
    const { load, answer } = gatedLoad();
    const { feed } = feedOf(load);
    const loading = feed.loadNewest();
    await answer([]);
    await loading;

    feed.seed(["1"]);

    assertEquals([feed.seedable, feed.ids], [false, []]);
});

Deno.test("a feed loading its newest page can't be seeded", () => {
    const { feed } = feedOf(gatedLoad().load);
    void feed.refresh();

    feed.seed(["1"]);

    assertEquals([feed.seedable, feed.ids], [false, []]);
});

Deno.test("the older page after seeding is asked from the last saved id", () => {
    const { feed, queries } = seeded();

    void feed.loadOlder();

    assertEquals(queries, [{ max_id: "1" }]);
});

Deno.test("a refresh that meets the saved ids shows new ones as incoming and drops gone ones", async () => {
    const { feed, answer } = seeded(["3", "2", "1"]);

    void feed.refresh();
    await answer(["4", "3", "1"]);

    assertEquals([feed.ids, feed.incoming, feed.cached], [["3", "1"], ["4"], false]);
});

Deno.test("a refresh that doesn't meet the saved ids replaces them", async () => {
    const { feed, answer } = seeded();

    void feed.refresh();
    await answer(["9", "8"]);

    assertEquals([feed.ids, feed.incoming, feed.cached], [["9", "8"], [], false]);
});

Deno.test("a failed refresh keeps the saved ids, still cached and without an error", async () => {
    const { feed, fail } = seeded();

    const refreshed = feed.refresh();
    await fail();

    assertEquals(await refreshed, "down");
    assertEquals([feed.ids, feed.cached, feed.error], [["2", "1"], true, undefined]);
});

Deno.test("what is pushed while the first refresh runs is kept", async () => {
    const { feed, answer } = seeded();
    void feed.refresh();

    feed.push("3");
    await answer(["2", "1"]);

    assertEquals([feed.ids, feed.incoming], [["2", "1"], ["3"]]);
});

Deno.test("catching up waits for a refresh that succeeds, then pages from the newest id", async () => {
    const { feed, queries, answer } = seeded();
    void feed.refresh();

    const caught = feed.catchUp();
    await answer(["2", "1"]);
    await answer([]);
    await caught;

    assertEquals(queries, [{}, { min_id: "2" }]);
});

Deno.test("refreshing what is saved joins a refresh that is running", async () => {
    const { feed, queries, answer } = seeded();
    void feed.refresh();

    const refreshed = feed.refreshCached();
    await answer(["2", "1"]);
    await refreshed;

    assertEquals(queries, [{}]);
    assertEquals([feed.cached, feed.stale], [false, false]);
});

Deno.test("catching up after a failed refresh refreshes again", async () => {
    const { feed, queries, answer, fail } = seeded();
    void feed.refresh();

    const caught = feed.catchUp();
    await fail();
    await answer(["3"]);
    await caught;

    assertEquals(queries, [{}, {}]);
    assertEquals([feed.ids, feed.cached, feed.stale], [["3"], false, false]);
});

Deno.test("catching up that can't refresh a cached feed marks it stale", async () => {
    const { feed, queries, fail } = seeded();

    const caught = feed.catchUp();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fail();
    await caught;

    assertEquals(queries, [{}]);
    assertEquals([feed.ids, feed.cached, feed.stale], [["2", "1"], true, true]);
});

Deno.test("catching up marks the feed stale if the refresh that replaced its own fails", async () => {
    const { feed, answer, fail } = seeded();
    const caught = feed.catchUp();
    await new Promise((resolve) => setTimeout(resolve, 0));
    void feed.refresh();

    await answer(["2", "1"]);
    await fail();
    await caught;

    assertEquals([feed.cached, feed.stale], [true, true]);
});

Deno.test("a feed loading an older page can't be seeded", () => {
    const { feed } = feedOf(gatedLoad().load);
    void feed.loadOlder();

    feed.seed(["1"]);

    assertEquals([feed.seedable, feed.ids], [false, []]);
});

Deno.test("seeding drops the saved ids from what is incoming", () => {
    const { feed } = feedOf(gatedLoad().load);
    feed.push("2");
    feed.push("3");

    feed.seed(["2", "1"]);

    assertEquals([feed.ids, feed.incoming], [["2", "1"], ["3"]]);
});

Deno.test("catching up waits for the refreshes that replaced its own before calling the feed stale", async () => {
    const { feed, answer } = seeded();
    const caught = feed.catchUp();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const staleMeanwhile: boolean[] = [];

    for (let replaced = 0; replaced < 2; replaced++) {
        void feed.refresh();
        await answer(["2", "1"]);
        staleMeanwhile.push(feed.stale);
    }
    await answer(["2", "1"]);
    await caught;

    assertEquals(staleMeanwhile, [false, false]);
    assertEquals([feed.cached, feed.stale], [false, false]);
});

Deno.test("catching up loads again after a failed first load, and not before one", async () => {
    const gate = gatedLoad();
    const { feed } = feedOf(gate.load);
    await feed.catchUp();
    const unopened = gate.queries.length;
    void feed.loadNewest();
    await gate.fail();
    const failed = feed.error;

    const caughtUp = feed.catchUp();
    await Promise.resolve();
    await gate.answer(["1"]);
    await caughtUp;

    assertEquals([unopened, failed], [0, "down"]);
    assertEquals([feed.ids, feed.error, gate.queries.length], [["1"], undefined, 2]);
});
