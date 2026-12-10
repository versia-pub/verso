import { assertEquals } from "@std/assert";
import type { PageQuery } from "../api/mod.ts";
import { settle } from "../live/testing.ts";
import { feedOf, groupFeedOf } from "./feed-testing.ts";

Deno.test("catching up gets pages after the newest id until one is empty", async () => {
    const queries: PageQuery[] = [];
    const pages = [["6", "5"], ["8", "7"], []];
    const { feed } = feedOf((query) => {
        queries.push(query);
        return Promise.resolve(query.min_id === undefined ? ["4", "3"] : pages.shift() ?? []);
    });
    await feed.loadNewest();

    await feed.catchUp();

    assertEquals(feed.incoming, ["8", "7", "6", "5"]);
    assertEquals(feed.stale, false);
    assertEquals(queries.slice(1), [{ min_id: "4" }, { min_id: "6" }, { min_id: "8" }]);
});

Deno.test("catching up with nothing new leaves incoming as it is", async () => {
    const { feed } = feedOf((query) => Promise.resolve(query.min_id === undefined ? ["1"] : []));
    await feed.loadNewest();
    feed.push("2");

    await feed.catchUp();

    assertEquals(feed.incoming, ["2"]);
    assertEquals(feed.stale, false);
});

Deno.test("catching up marks the feed stale when there are more than five pages", async () => {
    let next = 10;
    const { feed } = feedOf((query) =>
        Promise.resolve(query.min_id === undefined ? ["1"] : [String(next++)])
    );
    await feed.loadNewest();

    await feed.catchUp();

    assertEquals(next, 15);
    assertEquals(feed.stale, true);
    assertEquals(feed.incoming, []);
});

Deno.test("catching up gets the newest page of an empty feed as incoming, if it was loaded before", async () => {
    const queries: PageQuery[] = [];
    const pages = [[], ["1"]];
    const { feed } = feedOf(async (query) => {
        queries.push(query);
        await settle();

        return pages.shift() ?? [];
    });

    await feed.catchUp();
    assertEquals(queries, []);

    await feed.loadNewest();
    const caughtUp = feed.catchUp();

    assertEquals(feed.loading, false);

    await caughtUp;

    assertEquals(queries, [{}, {}]);
    assertEquals(feed.ids, []);
    assertEquals(feed.incoming, ["1"]);
});

Deno.test("catching up while the newest page loads waits, and asks for what came after it", async () => {
    const queries: PageQuery[] = [];
    const pages = [["1"], ["2"], []];
    const { feed } = feedOf(async (query) => {
        queries.push(query);
        await settle();

        return pages.shift() ?? [];
    });

    const loading = feed.loadNewest();
    await feed.catchUp();
    await loading;

    assertEquals(queries, [{}, { min_id: "1" }, { min_id: "2" }]);
    assertEquals(feed.ids, ["1"]);
    assertEquals(feed.incoming, ["2"]);
});

Deno.test("catching up while the newest page loads gets what came before a status pushed meanwhile", async () => {
    const queries: PageQuery[] = [];
    const pages = [["1"], ["3", "2"], []];
    const { feed } = feedOf(async (query) => {
        queries.push(query);
        await settle();

        return pages.shift() ?? [];
    });

    const loading = feed.loadNewest();
    feed.push("3");
    const caughtUp = feed.catchUp();
    feed.push("4");
    await Promise.all([loading, caughtUp]);

    assertEquals(queries[1], { min_id: "1" });
    assertEquals(feed.incoming, ["4", "3", "2"]);
});

Deno.test("catching up asks from what is incoming, when nothing is loading", async () => {
    const queries: PageQuery[] = [];
    const { feed } = feedOf((query) => {
        queries.push(query);

        return Promise.resolve(query.min_id === undefined ? ["1"] : []);
    });
    await feed.loadNewest();
    feed.push("2");

    await feed.catchUp();

    assertEquals(queries, [{}, { min_id: "2" }]);
});

Deno.test("an empty feed that was done can load older pages after catching up", async () => {
    const queries: PageQuery[] = [];
    const pages = [[], [], ["2"]];
    const { feed } = feedOf((query) => {
        queries.push(query);

        return Promise.resolve(pages.shift() ?? []);
    });
    await feed.loadNewest();
    await feed.loadOlder();

    assertEquals(feed.done, true);

    await feed.catchUp();
    feed.showIncoming();

    assertEquals(feed.done, false);

    await feed.loadOlder();

    assertEquals(queries.at(-1), { max_id: "2" });
});

Deno.test("a catch up of an empty feed that the newest page overtakes is dropped", async () => {
    const resolves: ((ids: readonly string[]) => void)[] = [];
    const { feed } = feedOf(() => new Promise((done) => resolves.push(done)));
    const first = feed.loadNewest();
    resolves[0]?.([]);
    await first;

    const caughtUp = feed.catchUp();
    await settle();
    const newest = feed.loadNewest();
    resolves[2]?.(["1"]);
    await newest;
    resolves[1]?.(["old"]);
    await caughtUp;

    assertEquals(feed.ids, ["1"]);
    assertEquals(feed.incoming, []);
});

Deno.test("a status pushed while catching up stays before the missed ones", async () => {
    const pages = [["3", "2"], []];
    const { feed } = feedOf(async (query) => {
        await settle();

        return query.min_id === undefined ? ["1"] : pages.shift() ?? [];
    });
    await feed.loadNewest();

    const caughtUp = feed.catchUp();
    feed.push("4");
    await caughtUp;

    assertEquals(feed.incoming, ["4", "3", "2"]);
});

Deno.test("catching up with five pages and then an empty one is not stale", async () => {
    let next = 10;
    const { feed } = feedOf((query) =>
        Promise.resolve(query.min_id === undefined ? ["1"] : next < 14 ? [String(next++)] : [])
    );
    await feed.loadNewest();

    await feed.catchUp();

    assertEquals(feed.stale, false);
    assertEquals(feed.incoming, ["13", "12", "11", "10"]);
});

Deno.test("catching up leaves an id that is incoming where it is and adds the missed ones before it", async () => {
    const pages = [["6", "5", "4"], []];
    const { feed } = feedOf((query) =>
        Promise.resolve(query.min_id === undefined ? ["3", "2"] : pages.shift() ?? [])
    );
    await feed.loadNewest();
    feed.push("5");

    await feed.catchUp();

    assertEquals(feed.incoming, ["6", "4", "5"]);
});

Deno.test("catching up does not add ids that are already shown or incoming", async () => {
    const pages = [["6", "5", "4", "3"], []];
    const { feed } = feedOf((query) =>
        Promise.resolve(query.min_id === undefined ? ["3", "2"] : pages.shift() ?? [])
    );
    await feed.loadNewest();
    feed.push("4");

    await feed.catchUp();

    assertEquals(feed.incoming, ["6", "5", "4"]);
});

Deno.test("catching up after a failed load clears the error", async () => {
    let fail = false;
    const { feed } = feedOf((query) =>
        fail
            ? Promise.reject(new Error("Timed out"))
            : Promise.resolve(query.min_id === undefined ? ["2", "1"] : [])
    );
    await feed.loadNewest();
    fail = true;
    await feed.loadOlder();
    assertEquals(feed.error, "Timed out");

    fail = false;
    await feed.catchUp();

    assertEquals(feed.error, undefined);
});

Deno.test("catching up puts a shown group that came again at the front", async () => {
    const pages = [["c", "b", "a"], ["a", "x"], []];
    const feed = groupFeedOf(() => Promise.resolve(pages.shift() ?? []));
    await feed.loadNewest();

    await feed.catchUp();

    assertEquals(feed.incoming, ["a", "x"]);

    feed.showIncoming();

    assertEquals(feed.ids, ["a", "x", "c", "b"]);
});
