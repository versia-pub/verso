import { assertEquals } from "@std/assert";
import { FakeTime } from "@std/testing/time";
import type { NotificationType, PageQuery, Status } from "../api/mod.ts";
import { groupResults, notificationGroup, status } from "../api/testing.ts";
import { StatusLookup } from "./lookup.ts";
import { Store } from "./store.ts";

const reply = (id: string, parent: string): Status => status({ id, in_reply_to_id: parent });

/** A store whose parent requests wait until answered, and lists the ids of each. */
const holding = () => {
    const asked: (readonly string[])[] = [];
    const answers: (() => void)[] = [];
    const store = new Store((ids) => {
        const { promise, resolve } = Promise.withResolvers<void>();
        asked.push(ids);
        answers.push(resolve);

        return promise;
    });

    return { store, asked, answer: () => answers.shift()?.() };
};

/** Loads a page by what it is asked for: `max_id`, `min_id` or neither. */
const paged = (pages: Record<string, readonly Status[]>) => (query: PageQuery) =>
    Promise.resolve(pages[query.max_id ?? query.min_id ?? "newest"] ?? []);

Deno.test("a page shows once its parents have arrived, and leaves no timer behind", async () => {
    using time = new FakeTime();
    const { store, asked, answer } = holding();
    const feed = store.feed("home", paged({ newest: [reply("2", "1")] }));

    const loading = feed.loadNewest();
    await time.tickAsync(499);
    const before = feed.ids;
    answer();
    await loading;

    assertEquals(asked, [["1"]]);
    assertEquals(before, []);
    assertEquals(feed.ids, ["2"]);
    assertEquals(time.next(), false);
});

Deno.test("a page whose parents don't arrive shows after 500 ms", async () => {
    using time = new FakeTime();
    const { store } = holding();
    const feed = store.feed("home", paged({ newest: [reply("2", "1")] }));

    void feed.loadNewest();
    await time.tickAsync(499);
    await time.runMicrotasks();
    const before = feed.ids;
    await time.tickAsync(1);
    await time.runMicrotasks();

    assertEquals(before, []);
    assertEquals(feed.ids, ["2"]);
});

Deno.test("a page without replies shows without asking or waiting", async () => {
    using _time = new FakeTime();
    const { store, asked } = holding();
    const feed = store.feed("home", paged({ newest: [status({ id: "2" })] }));

    await feed.loadNewest();

    assertEquals(asked, []);
    assertEquals(feed.ids, ["2"]);
});

Deno.test("a page whose parents are on it or in the store shows without waiting", async () => {
    using _time = new FakeTime();
    const requested: (readonly string[])[] = [];
    const store: Store = new Store((ids) => lookup.load(ids));
    const lookup = new StatusLookup(store, (ids) => {
        requested.push(ids);

        return Promise.resolve([]);
    }, () => {});
    store.addStatus(status({ id: "0" }));
    const page = [reply("3", "0"), reply("2", "1"), status({ id: "1" })];
    const feed = store.feed("home", paged({ newest: page }));

    await feed.loadNewest();

    assertEquals(requested, []);
    assertEquals(feed.ids, ["3", "2", "1"]);
});

Deno.test("an older page waits for its parents", async () => {
    using time = new FakeTime();
    const { store, asked, answer } = holding();
    const feed = store.feed("home", paged({ newest: [status({ id: "3" })], 3: [reply("2", "1")] }));
    await feed.loadNewest();

    const loading = feed.loadOlder();
    await time.runMicrotasks();
    const before = feed.ids;
    answer();
    await loading;

    assertEquals(asked, [["1"]]);
    assertEquals(before, ["3"]);
    assertEquals(feed.ids, ["3", "2"]);
});

Deno.test("catching up waits for the parents of what was missed", async () => {
    using time = new FakeTime();
    const { store, asked, answer } = holding();
    const feed = store.feed("home", paged({ newest: [status({ id: "2" })], 2: [reply("3", "1")] }));
    await feed.loadNewest();

    const catching = feed.catchUp();
    await time.runMicrotasks();
    const before = feed.incoming;
    answer();
    await catching;

    assertEquals(asked, [["1"]]);
    assertEquals(before, []);
    assertEquals(feed.incoming, ["3"]);
});

Deno.test("a newest page that waits for parents is dropped once a later one is asked for", async () => {
    using time = new FakeTime();
    const { store, answer } = holding();
    const pages = [[reply("2", "1")], [status({ id: "3" })]];
    const feed = store.feed("home", () => Promise.resolve(pages.shift() ?? []));

    const first = feed.loadNewest();
    await time.runMicrotasks();
    await feed.loadNewest();
    answer();
    await first;

    assertEquals(feed.ids, ["3"]);
});

Deno.test("a status deleted while the parents are awaited is not listed", async () => {
    using time = new FakeTime();
    const { store, answer } = holding();
    const boost = status({ id: "4", reblog: reply("2", "1") });
    const page = [boost, status({ id: "3" }), reply("2", "1")];
    const feed = store.feed("home", paged({ newest: page }));

    const loading = feed.loadNewest();
    await time.runMicrotasks();
    store.removeStatus("2");
    answer();
    await loading;

    assertEquals(feed.ids, ["3"]);
});

Deno.test("a feed whose rows don't show parents neither asks nor waits for them", async () => {
    const { store, asked } = holding();
    const feed = store.feed("pins", paged({ newest: [reply("2", "1")] }), { parents: false });

    await feed.loadNewest();

    assertEquals(feed.ids, ["2"]);
    assertEquals(asked, []);
});

/** A page of one group of `type` for each status. */
const groupsOf = (...groups: [NotificationType, Status][]) =>
    groupResults({
        statuses: groups.map(([, shown]) => shown),
        notification_groups: groups.map(([type, shown]) =>
            notificationGroup({ group_key: `${type}-${shown.id}`, type, status_id: shown.id })
        ),
    });

Deno.test("a group feed waits for the parent of a mention, and asks for none of a favourite", async () => {
    using time = new FakeTime();
    const { store, asked, answer } = holding();
    const page = groupsOf(["favourite", reply("3", "1")], ["mention", reply("4", "2")]);
    const feed = store.groupFeed("notifications", () => Promise.resolve(page));

    const loading = feed.loadNewest();
    await time.runMicrotasks();
    const before = feed.ids;
    answer();
    await loading;

    assertEquals(asked, [["2"]]);
    assertEquals(before, []);
    assertEquals(feed.ids, ["favourite-3", "mention-4"]);
});

for (const type of ["quote", "status"] as const) {
    Deno.test(`a group feed fetches the parent of a ${type} notification's reply`, async () => {
        using time = new FakeTime();
        const { store, asked, answer } = holding();
        const page = groupsOf([type, reply("3", "1")]);
        const feed = store.groupFeed("notifications", () => Promise.resolve(page));

        const loading = feed.loadNewest();
        await time.runMicrotasks();
        answer();
        await loading;

        assertEquals(asked, [["1"]]);
    });
}

Deno.test("a group feed of favourites and boosts of replies shows without asking", async () => {
    using _time = new FakeTime();
    const { store, asked } = holding();
    const page = groupsOf(["favourite", reply("3", "1")], ["reblog", reply("4", "2")]);
    const feed = store.groupFeed("notifications", () => Promise.resolve(page));

    await feed.loadNewest();

    assertEquals(asked, []);
    assertEquals(feed.ids, ["favourite-3", "reblog-4"]);
});
