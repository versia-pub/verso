import { assertEquals, assertNotStrictEquals, assertStrictEquals } from "@std/assert";
import type { PageQuery } from "../api/mod.ts";
import { settle } from "../live/testing.ts";
import { Feed } from "./feed.ts";

const feedOf = (load: (query: PageQuery) => Promise<readonly string[]>) => {
    const calls = { changed: 0 };
    const feed = new Feed("status", load, () => calls.changed++);

    return { feed, calls };
};

Deno.test("loading the newest page replaces what is shown and clears what is incoming", async () => {
    const { feed } = feedOf(() => Promise.resolve(["3", "2", "1", "2"]));
    feed.push("4");
    feed.markStale();

    await feed.loadNewest();

    assertEquals(feed.ids, ["3", "2", "1"]);
    assertEquals(feed.incoming, []);
    assertEquals(feed.stale, false);
    assertEquals(feed.loading, false);
});

Deno.test("loading an older page asks from the last id and skips ids already shown", async () => {
    const queries: PageQuery[] = [];
    const pages = [["3", "2"], ["2", "1"], []];
    const { feed } = feedOf((query) => {
        queries.push(query);
        return Promise.resolve(pages.shift() ?? []);
    });

    await feed.loadNewest();
    await feed.loadOlder();

    assertEquals(feed.ids, ["3", "2", "1"]);
    assertEquals(feed.done, false);

    await feed.loadOlder();

    assertEquals(feed.done, true);
    assertEquals(queries, [{}, { max_id: "2" }, { max_id: "1" }]);

    await feed.loadOlder();

    assertEquals(queries.length, 3);
});

Deno.test("a second loadOlder while one runs joins it", async () => {
    let asked = 0;
    const { feed } = feedOf(() => {
        asked++;
        return Promise.resolve(["1"]);
    });

    const first = feed.loadOlder();
    const second = feed.loadOlder();
    await first;

    assertStrictEquals(first, second);
    assertEquals(asked, 1);
    assertEquals(feed.ids, ["1"]);
});

Deno.test("an older page that arrives after the newest page was reloaded is dropped", async () => {
    const resolvers: ((ids: readonly string[]) => void)[] = [];
    const { feed } = feedOf(() => new Promise((resolve) => resolvers.push(resolve)));

    const older = feed.loadOlder();
    const newest = feed.loadNewest();
    resolvers[1](["5", "4"]);
    await newest;
    resolvers[0](["1"]);
    await older;

    assertEquals(feed.ids, ["5", "4"]);
    assertEquals(feed.loading, false);
});

Deno.test("an older newest page that arrives after a newer one is dropped", async () => {
    const resolvers: ((ids: readonly string[]) => void)[] = [];
    const { feed } = feedOf(() => new Promise((resolve) => resolvers.push(resolve)));

    const first = feed.loadNewest();
    const second = feed.loadNewest();
    resolvers[1](["6", "5"]);
    await second;
    resolvers[0](["4"]);
    await first;

    assertEquals(feed.ids, ["6", "5"]);
    assertEquals(feed.loading, false);
});

Deno.test("pushed ids go to the front of incoming, unless already known", async () => {
    const { feed } = feedOf(() => Promise.resolve(["2", "1"]));
    await feed.loadNewest();

    feed.push("3");
    feed.push("4");
    feed.push("3");
    feed.push("1");

    assertEquals(feed.incoming, ["4", "3"]);
    assertEquals(feed.ids, ["2", "1"]);
});

Deno.test("a push tells the listener once, and a known id tells it nothing", async () => {
    const { feed, calls } = feedOf(() => Promise.resolve(["2", "1"]));
    await feed.loadNewest();
    const before = calls.changed;

    feed.push("3");
    assertEquals(calls.changed, before + 1);

    feed.push("3");
    feed.push("1");
    assertEquals(calls.changed, before + 1);
});

Deno.test("a group push tells the listener, and a group already first tells it nothing", async () => {
    const changes = { count: 0 };
    const feed = new Feed("group", () => Promise.resolve(["a"]), () => changes.count++);
    await feed.loadNewest();
    const before = changes.count;

    feed.push("b");
    assertEquals(changes.count, before + 1);

    feed.showIncoming();
    feed.push("b");
    assertEquals(changes.count, before + 2);
});

Deno.test("a status pushed while the newest page loads is not incoming after it", async () => {
    let resolve: (ids: readonly string[]) => void = () => {};
    const { feed } = feedOf(() => new Promise((done) => resolve = done));
    const loading = feed.loadNewest();
    feed.push("live");

    resolve(["2", "1"]);
    await loading;

    assertEquals(feed.ids, ["2", "1"]);
    assertEquals(feed.incoming, []);
});

Deno.test("showing what is incoming moves it to the front", async () => {
    const { feed } = feedOf(() => Promise.resolve(["2", "1"]));
    await feed.loadNewest();
    feed.push("3");
    feed.push("4");

    feed.showIncoming();

    assertEquals(feed.ids, ["4", "3", "2", "1"]);
    assertEquals(feed.incoming, []);
});

Deno.test("prepending shows an id at the front and drops it from incoming", async () => {
    const { feed, calls } = feedOf(() => Promise.resolve(["2", "1"]));
    await feed.loadNewest();
    feed.push("3");
    const before = calls.changed;

    feed.prepend("3");

    assertEquals(feed.ids, ["3", "2", "1"]);
    assertEquals(feed.incoming, []);
    assertEquals(calls.changed, before + 1);

    feed.prepend("4");
    feed.prepend("4");

    assertEquals(feed.ids, ["4", "3", "2", "1"]);
    assertEquals(calls.changed, before + 2);
});

Deno.test("an id that was prepended is ignored when it is pushed", async () => {
    const { feed } = feedOf(() => Promise.resolve(["1"]));
    await feed.loadNewest();

    feed.prepend("2");
    feed.push("2");

    assertEquals(feed.ids, ["2", "1"]);
    assertEquals(feed.incoming, []);
});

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

Deno.test("catching up loads the newest page of an empty feed, if it was loaded before", async () => {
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
    await feed.catchUp();

    assertEquals(queries, [{}, {}]);
    assertEquals(feed.ids, ["1"]);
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

Deno.test("a failed load is kept as an error and cleared by the next load", async () => {
    let fail = true;
    const { feed } = feedOf(() =>
        fail ? Promise.reject(new Error("Instance is down")) : Promise.resolve(["1"])
    );

    await feed.loadNewest();

    assertEquals(feed.error, "Instance is down");
    assertEquals(feed.loading, false);

    fail = false;
    await feed.loadNewest();

    assertEquals(feed.error, undefined);
    assertEquals(feed.ids, ["1"]);
});

Deno.test("a failed older page and a failed catch up are kept as errors", async () => {
    let fail = false;
    const { feed } = feedOf(() =>
        fail ? Promise.reject(new Error("Timed out")) : Promise.resolve(["1"])
    );
    await feed.loadNewest();
    fail = true;

    await feed.loadOlder();

    assertEquals(feed.error, "Timed out");
    assertEquals(feed.ids, ["1"]);

    await feed.catchUp();

    assertEquals(feed.error, "Timed out");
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

Deno.test("removing ids drops them from what is shown and what is incoming", async () => {
    const { feed, calls } = feedOf(() => Promise.resolve(["3", "2", "1"]));
    await feed.loadNewest();
    feed.push("4");
    const before = calls.changed;

    feed.remove(["2", "4"]);
    feed.remove(["9"]);

    assertEquals(feed.ids, ["3", "1"]);
    assertEquals(feed.incoming, []);
    assertEquals(calls.changed, before + 1);
});

Deno.test("marking stale twice calls changed once", () => {
    const { feed, calls } = feedOf(() => Promise.resolve([]));

    feed.markStale();
    feed.markStale();

    assertEquals(calls.changed, 1);
});

Deno.test("loadOlder while the newest page loads waits and asks from the new last id", async () => {
    const queries: PageQuery[] = [];
    const resolvers: ((ids: readonly string[]) => void)[] = [];
    const { feed } = feedOf((query) => {
        queries.push(query);
        return new Promise((resolve) => resolvers.push(resolve));
    });

    const newest = feed.loadNewest();
    const older = feed.loadOlder();
    assertEquals(feed.loading, true);
    resolvers[0](["5", "4"]);
    await newest;
    assertEquals(feed.loading, true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    resolvers[1](["3"]);
    await older;

    assertEquals(queries, [{}, { max_id: "4" }]);
    assertEquals(feed.ids, ["5", "4", "3"]);
    assertEquals(feed.loading, false);
});

Deno.test("loadNewest drops the older load being joined, so loadOlder starts a new one", async () => {
    const queries: PageQuery[] = [];
    const resolvers: ((ids: readonly string[]) => void)[] = [];
    const { feed } = feedOf((query) => {
        queries.push(query);
        return new Promise((resolve) => resolvers.push(resolve));
    });

    const first = feed.loadNewest();
    resolvers[0](["5"]);
    await first;
    const stale = feed.loadOlder();
    const newest = feed.loadNewest();
    const older = feed.loadOlder();
    resolvers[1](["1"]);
    resolvers[2](["6", "5"]);
    await Promise.all([stale, newest]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    resolvers[3](["4"]);
    await older;

    assertNotStrictEquals(stale, older);
    assertEquals(queries.at(-1), { max_id: "5" });
    assertEquals(feed.ids, ["6", "5", "4"]);
});

const groupFeedOf = (load: (query: PageQuery) => Promise<readonly string[]>) => {
    const cursors = {
        older: (id: string) => `older-${id}`,
        newer: (id: string) => `newer-${id}`,
    };

    return new Feed("group", load, () => {}, cursors);
};

Deno.test("a feed with cursors pages by them", async () => {
    const queries: PageQuery[] = [];
    const pages = [["b", "a"], ["c"], ["d"], []];
    const feed = groupFeedOf((query) => {
        queries.push(query);
        return Promise.resolve(pages.shift() ?? []);
    });

    await feed.loadNewest();
    await feed.loadOlder();
    await feed.catchUp();

    assertEquals(queries, [{}, { max_id: "older-a" }, { min_id: "newer-b" }, {
        min_id: "newer-d",
    }]);
});

Deno.test("a group already shown is queued by push to move to the front, unless it is there", async () => {
    const feed = groupFeedOf(() => Promise.resolve(["c", "b", "a"]));
    await feed.loadNewest();

    feed.push("c");

    assertEquals(feed.incoming, []);

    feed.push("a");
    feed.push("new");
    feed.push("a");

    assertEquals(feed.incoming, ["a", "new"]);

    feed.showIncoming();

    assertEquals(feed.ids, ["a", "new", "c", "b"]);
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

Deno.test("a group pushed while the newest page loads stays incoming, and a status doesn't", async () => {
    let resolve: (ids: readonly string[]) => void = () => {};
    const groups = groupFeedOf(() => new Promise((done) => resolve = done));
    const loading = groups.loadNewest();
    groups.push("live");

    resolve(["b", "a"]);
    await loading;

    assertEquals(groups.ids, ["b", "a"]);
    assertEquals(groups.incoming, ["live"]);

    groups.push("old");
    const again = groups.loadNewest();
    resolve(["c"]);
    await again;

    assertEquals(groups.incoming, []);
});

Deno.test("a shown group pushed after another is queued in front of it", async () => {
    const feed = groupFeedOf(() => Promise.resolve(["a"]));
    await feed.loadNewest();

    feed.push("b");
    feed.push("a");

    assertEquals(feed.incoming, ["a", "b"]);
});
