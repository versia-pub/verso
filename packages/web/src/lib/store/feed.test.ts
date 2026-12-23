import { assertEquals, assertNotStrictEquals, assertStrictEquals } from "@std/assert";
import type { PageQuery } from "../api/mod.ts";
import { feedOf, groupFeedOf } from "./feed-testing.ts";
import { Feed } from "./feed.ts";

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

Deno.test("a feed is settled after its first load, whether it failed or not", async () => {
    let fail = true;
    const { feed } = feedOf(() =>
        fail ? Promise.reject(new Error("Instance is down")) : Promise.resolve(["1"])
    );

    assertEquals(feed.settled, false);

    await feed.loadNewest();

    assertEquals(feed.settled, true);

    fail = false;
    await feed.loadNewest();

    assertEquals(feed.settled, true);
});

Deno.test("a feed is not settled by a load that a later one replaced", async () => {
    const first = Promise.withResolvers<string[]>();
    const second = Promise.withResolvers<string[]>();
    const pages = [first.promise, second.promise];
    const { feed } = feedOf(() => pages.shift() ?? Promise.resolve([]));

    const one = feed.loadNewest();
    const two = feed.loadNewest();
    first.resolve(["1"]);
    await one;

    assertEquals(feed.settled, false);

    second.resolve(["2"]);
    await two;

    assertEquals(feed.settled, true);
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

Deno.test("an empty newest page ends the feed, until one with posts", async () => {
    const pages = [[], ["1"]];
    const { feed } = feedOf(() => Promise.resolve(pages.shift() ?? []));

    await feed.loadNewest();
    assertEquals(feed.done, true);

    await feed.loadNewest();
    assertEquals(feed.done, false);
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

Deno.test("a status pushed while the newest page loads stays incoming if the page lacks it", async () => {
    let resolve: (ids: readonly string[]) => void = () => {};
    const { feed } = feedOf(() => new Promise((done) => resolve = done));
    const loading = feed.loadNewest();
    feed.push("2");
    feed.push("shown");
    feed.showIncoming();
    feed.push("live");

    resolve(["2", "1"]);
    await loading;

    assertEquals(feed.ids, ["2", "1"]);
    assertEquals(feed.incoming, ["live", "shown"]);
});

Deno.test("a status prepended while the newest page loads isn't lost if the page lacks it", async () => {
    let resolve: (ids: readonly string[]) => void = () => {};
    const { feed } = feedOf(() => new Promise((done) => resolve = done));
    const loading = feed.loadNewest();
    feed.prepend("posted");

    resolve(["1"]);
    await loading;

    assertEquals(feed.ids, ["1"]);
    assertEquals(feed.incoming, ["posted"]);
});

Deno.test("a status removed while the newest page loads doesn't come back", async () => {
    let resolve: (ids: readonly string[]) => void = () => {};
    const { feed } = feedOf(() => new Promise((done) => resolve = done));
    const loading = feed.loadNewest();
    feed.push("live");
    feed.remove(["live"]);

    resolve(["1"]);
    await loading;

    assertEquals(feed.incoming, []);
});

Deno.test("a group the newest page has first isn't incoming, though it was pushed meanwhile", async () => {
    let resolve: (ids: readonly string[]) => void = () => {};
    const groups = groupFeedOf(() => new Promise((done) => resolve = done));
    const loading = groups.loadNewest();
    groups.push("b");
    groups.push("a");

    resolve(["a", "b"]);
    await loading;

    assertEquals(groups.incoming, ["b"]);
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

Deno.test("a failed older page is kept as an error, and a failed catch up makes the feed stale", async () => {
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

    assertEquals(feed.error, undefined);
    assertEquals(feed.stale, true);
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

Deno.test("a group pushed while the newest page loads stays incoming, and one pushed before doesn't", async () => {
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
