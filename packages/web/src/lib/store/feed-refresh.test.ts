import { assertEquals } from "@std/assert";
import type { PageQuery } from "../api/mod.ts";
import { settle } from "../live/testing.ts";
import { feedOf, groupFeedOf } from "./feed-testing.ts";

/** A load that answers with `pages` in turn and notes what it was asked. */
const pagesOf = (...pages: (readonly string[] | Promise<readonly string[]>)[]): {
    load: (query: PageQuery) => Promise<readonly string[]>;
    queries: PageQuery[];
} => {
    const queries: PageQuery[] = [];
    const load = (query: PageQuery): Promise<readonly string[]> => {
        queries.push(query);

        return Promise.resolve(pages.shift() ?? []);
    };

    return { load, queries };
};

Deno.test("a refresh keeps the older pages and the tail when the newest page meets them", async () => {
    const { load, queries } = pagesOf(["4", "3"], ["2", "1"], ["4", "3"]);
    const { feed } = feedOf(load);
    await feed.loadNewest();
    await feed.loadOlder();

    await feed.refresh();

    assertEquals(feed.ids, ["4", "3", "2", "1"]);

    await feed.loadOlder();

    assertEquals(queries.at(-1), { max_id: "1" });
});

Deno.test("a refresh that meets what is shown leaves a finished feed done", async () => {
    const { load } = pagesOf(["2", "1"], [], ["3", "2", "1"]);
    const { feed } = feedOf(load);
    await feed.loadNewest();
    await feed.loadOlder();

    await feed.refresh();

    assertEquals(feed.done, true);
});

Deno.test("new ids of a refresh are incoming, and showing them puts them first in order", async () => {
    const { load } = pagesOf(["2", "1"], ["4", "3", "2", "1"]);
    const { feed } = feedOf(load);
    await feed.loadNewest();

    await feed.refresh();

    assertEquals(feed.ids, ["2", "1"]);
    assertEquals(feed.incoming, ["4", "3"]);

    feed.showIncoming();

    assertEquals(feed.ids, ["4", "3", "2", "1"]);
});

Deno.test("an id that is incoming and in the refreshed page is held once", async () => {
    const { load } = pagesOf(["2", "1"], ["4", "3", "2", "1"]);
    const { feed } = feedOf(load);
    await feed.loadNewest();
    feed.push("3");

    await feed.refresh();

    assertEquals(feed.ids, ["2", "1"]);
    assertEquals(feed.incoming, ["4", "3"]);
});

Deno.test("an incoming id that the page has after a shown one is only shown", async () => {
    const { load } = pagesOf(["3", "1"], ["3", "2", "1"]);
    const { feed } = feedOf(load);
    await feed.loadNewest();
    feed.push("2");

    await feed.refresh();

    assertEquals(feed.ids, ["3", "2", "1"]);
    assertEquals(feed.incoming, []);
});

Deno.test("a refresh drops an id that the page no longer has", async () => {
    const { load } = pagesOf(["3", "2", "1"], ["0"], ["3", "1"]);
    const { feed } = feedOf(load);
    await feed.loadNewest();
    await feed.loadOlder();

    await feed.refresh();

    assertEquals(feed.ids, ["3", "1", "0"]);
});

Deno.test("an id that a refresh moves up is held once", async () => {
    const { load } = pagesOf(["3", "1"], ["3", "2"]);
    const { feed } = feedOf(load);
    await feed.loadNewest();
    feed.push("2");
    feed.showIncoming();

    await feed.refresh();

    assertEquals(feed.ids, ["3", "2", "1"]);
});

Deno.test("a new id in the middle of a refreshed page is shown in its place", async () => {
    const { load } = pagesOf(["4", "2"], ["5", "4", "3", "2"]);
    const { feed } = feedOf(load);
    await feed.loadNewest();

    await feed.refresh();

    assertEquals(feed.ids, ["4", "3", "2"]);
    assertEquals(feed.incoming, ["5"]);
});

Deno.test("a refresh that doesn't meet what is shown replaces it", async () => {
    const { load, queries } = pagesOf(["2", "1"], [], ["9", "8"]);
    const { feed } = feedOf(load);
    await feed.loadNewest();
    await feed.loadOlder();

    await feed.refresh();

    assertEquals(feed.ids, ["9", "8"]);
    assertEquals(feed.incoming, []);
    assertEquals(feed.done, false);

    await feed.loadOlder();

    assertEquals(queries.at(-1), { max_id: "8" });
});

Deno.test("a refresh of a stale feed replaces what is shown and clears stale", async () => {
    const { load } = pagesOf(["2", "1"], ["3", "2"]);
    const { feed } = feedOf(load);
    await feed.loadNewest();
    feed.markStale();

    await feed.refresh();

    assertEquals(feed.ids, ["3", "2"]);
    assertEquals(feed.incoming, []);
    assertEquals(feed.stale, false);
});

Deno.test("a refresh fills an empty feed and settles it", async () => {
    const { load, queries } = pagesOf(["2", "1"]);
    const { feed } = feedOf(load);

    const message = await feed.refresh();

    assertEquals(message, undefined);
    assertEquals(feed.ids, ["2", "1"]);
    assertEquals(feed.settled, true);

    await feed.catchUp();

    assertEquals(queries.at(-1), { min_id: "2" });
});

Deno.test("a refresh that gets an empty page empties the feed", async () => {
    const { load } = pagesOf(["2", "1"], []);
    const { feed } = feedOf(load);
    await feed.loadNewest();

    await feed.refresh();

    assertEquals(feed.ids, []);
    assertEquals(feed.incoming, []);
});

Deno.test("a refresh of a group feed replaces it, even when the page meets it", async () => {
    const { load } = pagesOf(["b", "a"], ["c", "b"]);
    const feed = groupFeedOf(load);
    await feed.loadNewest();

    await feed.refresh();

    assertEquals(feed.ids, ["c", "b"]);
    assertEquals(feed.incoming, []);
});

Deno.test("an id pushed while refreshing stays incoming if the page lacks it", async () => {
    const page = Promise.withResolvers<string[]>();
    const { load } = pagesOf(["2", "1"], page.promise);
    const { feed } = feedOf(load);
    await feed.loadNewest();

    const refreshed = feed.refresh();
    feed.push("4");
    page.resolve(["3", "2", "1"]);
    await refreshed;

    assertEquals(feed.ids, ["2", "1"]);
    assertEquals(feed.incoming, ["4", "3"]);
});

Deno.test("an id pushed and shown while refreshing isn't lost if the page lacks it", async () => {
    const page = Promise.withResolvers<string[]>();
    const { load } = pagesOf(["2", "1"], page.promise);
    const { feed } = feedOf(load);
    await feed.loadNewest();

    const refreshed = feed.refresh();
    feed.push("4");
    feed.showIncoming();
    page.resolve(["3", "2", "1"]);
    await refreshed;

    assertEquals(feed.ids, ["2", "1"]);
    assertEquals(feed.incoming, ["4", "3"]);
});

Deno.test("a refresh never sets loading and calls changed once", async () => {
    const page = Promise.withResolvers<string[]>();
    const { load } = pagesOf(["1"], page.promise);
    const { feed, calls } = feedOf(load);
    await feed.loadNewest();
    const before = calls.changed;

    const refreshed = feed.refresh();

    assertEquals(feed.loading, false);
    assertEquals(calls.changed, before);

    page.resolve(["2", "1"]);
    await refreshed;

    assertEquals(feed.loading, false);
    assertEquals(calls.changed, before + 1);
});

Deno.test("a failed refresh keeps what there is and resolves to the message", async () => {
    let fail = false;
    const { feed } = feedOf(() =>
        fail ? Promise.reject(new Error("Instance is down")) : Promise.resolve(["2", "1"])
    );
    await feed.loadNewest();
    await feed.loadOlder();
    feed.push("3");
    feed.markStale();
    fail = true;

    const message = await feed.refresh();

    assertEquals(message, "Instance is down");
    assertEquals(feed.error, undefined);
    assertEquals(feed.ids, ["2", "1"]);
    assertEquals(feed.incoming, ["3"]);
    assertEquals(feed.done, false);
    assertEquals(feed.stale, true);
    assertEquals(feed.settled, true);
});

Deno.test("a failed refresh leaves an earlier error, and one that works clears it", async () => {
    let failure: string | undefined = "Timed out";
    const { feed } = feedOf(() =>
        failure === undefined ? Promise.resolve(["1"]) : Promise.reject(new Error(failure))
    );
    await feed.loadNewest();
    failure = "Instance is down";

    await feed.refresh();

    assertEquals(feed.error, "Timed out");

    failure = undefined;
    await feed.refresh();

    assertEquals(feed.error, undefined);
});

Deno.test("a refresh drops a running older load and ends its loading", async () => {
    const older = Promise.withResolvers<string[]>();
    const { load } = pagesOf(["3", "2"], older.promise, ["3", "2"]);
    const { feed, calls } = feedOf(load);
    await feed.loadNewest();
    const dropped = feed.loadOlder();
    const before = calls.changed;

    const refreshed = feed.refresh();

    assertEquals(feed.loading, false);
    assertEquals(calls.changed, before + 1);

    await refreshed;
    older.resolve(["1"]);
    await dropped;

    assertEquals(feed.ids, ["3", "2"]);
    assertEquals(feed.loading, false);
});

Deno.test("loadOlder during a refresh waits for it and asks from what it left", async () => {
    const page = Promise.withResolvers<string[]>();
    const { load, queries } = pagesOf(["2", "1"], page.promise, ["7"]);
    const { feed } = feedOf(load);
    await feed.loadNewest();

    const refreshed = feed.refresh();
    const older = feed.loadOlder();
    await settle();

    assertEquals(queries.length, 2);

    page.resolve(["9", "8"]);
    await Promise.all([refreshed, older]);

    assertEquals(queries.at(-1), { max_id: "8" });
    assertEquals(feed.ids, ["9", "8", "7"]);
});

Deno.test("loadOlder during a refresh that fails still loads the older page after it", async () => {
    const page = Promise.withResolvers<string[]>();
    const { load, queries } = pagesOf(["3", "2"], page.promise, ["1"]);
    const { feed } = feedOf(load);
    await feed.loadNewest();

    const refreshed = feed.refresh();
    const older = feed.loadOlder();
    await settle();

    assertEquals(queries.length, 2);

    page.reject(new Error("Timed out"));
    await Promise.all([refreshed, older]);

    assertEquals(queries.at(-1), { max_id: "2" });
    assertEquals(feed.ids, ["3", "2", "1"]);
});

Deno.test("loadNewest during a refresh wins over it", async () => {
    const slow = Promise.withResolvers<string[]>();
    const { load } = pagesOf(["1"], slow.promise, ["3"]);
    const { feed, calls } = feedOf(load);
    await feed.loadNewest();

    const refreshed = feed.refresh();
    await feed.loadNewest();
    const before = calls.changed;
    slow.resolve(["2", "1"]);

    assertEquals(await refreshed, undefined);
    assertEquals(feed.ids, ["3"]);
    assertEquals(feed.incoming, []);
    assertEquals(calls.changed, before);
});

Deno.test("a refresh during loadNewest joins it and gives its message on failure", async () => {
    const page = Promise.withResolvers<string[]>();
    const { load, queries } = pagesOf(page.promise);
    const { feed } = feedOf(load);

    const loading = feed.loadNewest();
    const refreshed = feed.refresh();
    page.reject(new Error("Instance is down"));
    await loading;

    assertEquals(await refreshed, "Instance is down");
    assertEquals(feed.error, "Instance is down");
    assertEquals(queries.length, 1);
});

Deno.test("catching up during a refresh waits for it", async () => {
    const page = Promise.withResolvers<string[]>();
    const { load, queries } = pagesOf(["1"], page.promise);
    const { feed } = feedOf(load);
    await feed.loadNewest();

    const refreshed = feed.refresh();
    const caughtUp = feed.catchUp();
    await settle();

    assertEquals(queries.length, 2);

    page.resolve(["2", "1"]);
    await Promise.all([refreshed, caughtUp]);

    assertEquals(queries.slice(2), [{ min_id: "2" }]);
    assertEquals(feed.incoming, ["2"]);
});

Deno.test("catching up after a refresh puts what it gets before what the refresh brought", async () => {
    const page = Promise.withResolvers<string[]>();
    const { load, queries } = pagesOf(["1"], page.promise, ["4", "3"], []);
    const { feed } = feedOf(load);
    await feed.loadNewest();

    const refreshed = feed.refresh();
    const caughtUp = feed.catchUp();
    feed.push("5");
    page.resolve(["2", "1"]);
    await Promise.all([refreshed, caughtUp]);

    assertEquals(queries.slice(2), [{ min_id: "2" }, { min_id: "4" }]);
    assertEquals(feed.incoming, ["5", "4", "3", "2"]);
});

Deno.test("catching up after a refresh keeps the order of a pushed id that the page has", async () => {
    const page = Promise.withResolvers<string[]>();
    const { load, queries } = pagesOf(["1"], page.promise, ["5"], []);
    const { feed } = feedOf(load);
    await feed.loadNewest();

    const refreshed = feed.refresh();
    const caughtUp = feed.catchUp();
    feed.push("3");
    page.resolve(["4", "3", "1"]);
    await Promise.all([refreshed, caughtUp]);

    assertEquals(queries.slice(2), [{ min_id: "4" }, { min_id: "5" }]);
    assertEquals(feed.incoming, ["5", "4", "3"]);
});

Deno.test("a refresh whose page ends at an id pushed meanwhile replaces what is shown", async () => {
    const page = Promise.withResolvers<string[]>();
    const { load } = pagesOf(["1"], page.promise);
    const { feed } = feedOf(load);
    await feed.loadNewest();

    const refreshed = feed.refresh();
    feed.push("3");
    feed.showIncoming();
    page.resolve(["4", "3"]);
    await refreshed;

    assertEquals(feed.ids, ["4", "3"]);
    assertEquals(feed.incoming, []);
    assertEquals(feed.done, false);
});

Deno.test("a refresh replaces one that hangs, whose page is dropped if it comes", async () => {
    const hung = Promise.withResolvers<string[]>();
    const { load, queries } = pagesOf(["1"], hung.promise, ["3", "2", "1"]);
    const { feed } = feedOf(load);
    await feed.loadNewest();
    const first = feed.refresh();

    const second = await feed.refresh();
    hung.resolve(["2", "1"]);
    await first;

    assertEquals(second, undefined);
    assertEquals(queries.length, 3);
    assertEquals(feed.ids, ["1"]);
    assertEquals(feed.incoming, ["3", "2"]);
});

Deno.test("an older id removed during a refresh stays gone", async () => {
    const page = Promise.withResolvers<string[]>();
    const { load } = pagesOf(["3", "2"], ["1"], page.promise);
    const { feed } = feedOf(load);
    await feed.loadNewest();
    await feed.loadOlder();

    const refreshed = feed.refresh();
    feed.remove(["1"]);
    page.resolve(["3", "2"]);
    await refreshed;

    assertEquals(feed.ids, ["3", "2"]);
});
