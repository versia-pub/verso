import { assertEquals, assertRejects } from "@std/assert";
import type { Account } from "../../api/mod.ts";
import { groupResults, notification, notificationGroup } from "../../api/testing.ts";
import { account } from "../../../../../client-api/testing.ts";
import { settle } from "../../live/testing.ts";
import { Store } from "../../store/store.ts";
import type { Page } from "../../load/paged-list.svelte.ts";
import { importRunes } from "../../testing/runes.ts";
import type { RequestsContext } from "./requests.ts";

const { FollowRequests } = await importRunes<typeof import("./requests.ts")>(
    import.meta.resolve("./requests.ts"),
);

const accountOf = (id: string): Account => ({ ...account, id, username: `user${id}` });

/** A page of the accounts `ids`, followed by `rest` if there are any. */
const pageOf = (ids: string[], rest: Page<Account> | undefined): Page<Account> => ({
    items: ids.map(accountOf),
    hasNext: rest !== undefined,
    next: () => Promise.resolve(rest),
});

type Options = { first?: Page<Account>; count?: number; withFeed?: boolean };

/** A `FollowRequests` over fakes, with a notifications feed of three follow request groups. */
const setup = async (
    { first = pageOf([], undefined), count = 3, withFeed = true }: Options = {},
) => {
    const store = new Store();
    const calls = { lists: 0, authorized: [] as string[], rejected: [] as string[], changes: 0 };
    const holds: PromiseWithResolvers<void>[] = [];
    const answers = {
        authorize: (_id: string): Promise<unknown> => Promise.resolve({}),
        reject: (_id: string): Promise<unknown> => Promise.resolve({}),
        list: (): Promise<Page<Account>> => Promise.resolve(first),
    };
    const feed = store.groupFeed(
        "notifications",
        () =>
            Promise.resolve(groupResults({
                accounts: [accountOf("1"), accountOf("2"), accountOf("3")],
                notification_groups: [
                    notificationGroup({
                        group_key: "ungrouped-30",
                        type: "follow_request",
                        most_recent_notification_id: "30",
                        sample_account_ids: ["1"],
                    }),
                    notificationGroup({
                        group_key: "fav",
                        type: "favourite",
                        most_recent_notification_id: "29",
                        sample_account_ids: ["1"],
                    }),
                    notificationGroup({
                        group_key: "ungrouped-28",
                        type: "follow_request",
                        most_recent_notification_id: "28",
                        sample_account_ids: ["2"],
                    }),
                ],
            })),
    );
    await feed.loadNewest();

    const context: RequestsContext = {
        list: () => {
            calls.lists++;
            return answers.list();
        },
        authorize: (id) => {
            calls.authorized.push(id);
            return answers.authorize(id);
        },
        reject: (id) => {
            calls.rejected.push(id);
            return answers.reject(id);
        },
        store,
        ...(withFeed ? { feed } : {}),
        count,
        onChange: () => calls.changes++,
        hold: () => {
            const hold = Promise.withResolvers<void>();
            holds.push(hold);

            return hold.promise;
        },
    };
    /** Ends the hold of the `n`th answer, and lets what follows it run. */
    const release = async (n = 0): Promise<void> => {
        holds[n].resolve();
        await settle();
    };

    return { requests: new FollowRequests(context), store, feed, calls, answers, holds, release };
};

Deno.test("loadMore loads the first page, then each older one, until there is none", async () => {
    const { requests, store } = await setup({
        first: pageOf(["1", "2"], pageOf(["3"], undefined)),
    });

    await requests.loadMore();
    assertEquals([requests.ids, requests.done], [["1", "2"], false]);
    await requests.loadMore();
    await requests.loadMore();

    assertEquals([requests.ids, requests.done, requests.loading], [["1", "2", "3"], true, false]);
    assertEquals(store.account("3")?.username, "user3");
});

Deno.test("loadMore while one loads joins it", async () => {
    const { requests, calls, answers } = await setup({ first: pageOf(["1"], undefined) });
    const list = Promise.withResolvers<Page<Account>>();
    answers.list = () => list.promise;

    const first = requests.loadMore();
    const second = requests.loadMore();
    assertEquals(requests.loading, true);
    list.resolve(pageOf(["1"], undefined));
    await Promise.all([first, second]);

    assertEquals([calls.lists, requests.ids, requests.loading], [1, ["1"], false]);
});

Deno.test("loadMore with no requests is done", async () => {
    const { requests } = await setup();

    await requests.loadMore();

    assertEquals([requests.ids, requests.done, requests.error], [[], true, undefined]);
});

Deno.test("a failed loadMore sets the error and the next one tries again", async () => {
    const { requests, answers } = await setup({ first: pageOf(["1"], undefined) });
    const list = answers.list;
    answers.list = () => Promise.reject(new Error("down"));

    await requests.loadMore();
    assertEquals([requests.ids, requests.error, requests.done], [[], "down", false]);
    answers.list = list;
    await requests.loadMore();

    assertEquals([requests.ids, requests.error], [["1"], undefined]);
});

Deno.test("accept marks the request pending, shows the outcome, then drops it and its notification", async () => {
    const { requests, feed, calls, answers, release } = await setup({
        first: pageOf(["1", "2"], undefined),
        count: 2,
    });
    await requests.loadMore();
    const sent = Promise.withResolvers<unknown>();
    answers.authorize = () => sent.promise;

    const accepted = requests.accept("1");
    assertEquals(requests.pending("1"), true);
    assertEquals(requests.pending("2"), false);
    sent.resolve({});
    await accepted;

    assertEquals(calls.authorized, ["1"]);
    assertEquals([requests.pending("1"), requests.ids, requests.count], [false, ["1", "2"], 1]);
    assertEquals([requests.outcome("1"), requests.outcome("2")], ["accepted", undefined]);
    assertEquals(feed.ids, ["ungrouped-30", "fav", "ungrouped-28"]);

    await release();

    assertEquals([requests.ids, requests.count, requests.outcome("1")], [["2"], 1, "accepted"]);
    assertEquals(feed.ids, ["fav", "ungrouped-28"]);
});

Deno.test("decline calls reject and records the outcome", async () => {
    const { requests, calls, release } = await setup({ first: pageOf(["2"], undefined), count: 1 });
    await requests.loadMore();

    await requests.decline("2");

    assertEquals(calls.rejected, ["2"]);
    assertEquals([requests.ids, requests.count, requests.outcome("2")], [["2"], 0, "declined"]);
    await release();
    assertEquals(requests.ids, []);
});

Deno.test("an answer drops the follow request group that is incoming too, and no other", async () => {
    const { requests, store, feed, release } = await setup({ first: pageOf(["2"], undefined) });
    store.addLiveNotification(
        notification({ id: "40", type: "follow_request", account: accountOf("2") }),
        [],
    );
    feed.push("ungrouped-40");
    store.addLiveNotification(
        notification({ id: "41", type: "follow_request", account: accountOf("3") }),
        [],
    );
    feed.push("ungrouped-41");
    await requests.loadMore();

    await requests.accept("2");
    await release();

    assertEquals(feed.ids, ["ungrouped-30", "fav"]);
    assertEquals(feed.incoming, ["ungrouped-41"]);
});

Deno.test("the count doesn't go below 0", async () => {
    const { requests } = await setup({ first: pageOf(["1"], undefined), count: 0 });

    await requests.accept("1");

    assertEquals(requests.count, 0);
});

Deno.test("accept works without a feed, and for a request that isn't listed", async () => {
    const { requests, calls, release } = await setup({ withFeed: false, count: 5 });

    await requests.accept("9");
    await release();

    assertEquals([calls.authorized, requests.count, requests.outcome("9")], [["9"], 4, "accepted"]);
});

Deno.test("a failed accept rejects, keeps the request and clears pending, with no error", async () => {
    const { requests, feed, answers, holds, calls } = await setup({
        first: pageOf(["1"], undefined),
        count: 1,
    });
    await requests.loadMore();
    let changes = 0;
    answers.authorize = () => {
        changes = calls.changes;
        return Promise.reject(new Error("refused"));
    };

    await assertRejects(() => requests.accept("1"), Error, "refused");

    assertEquals(holds.length, 0);
    assertEquals([requests.pending("1"), requests.ids, requests.count], [false, ["1"], 1]);
    assertEquals([requests.outcome("1"), requests.error], [undefined, undefined]);
    assertEquals(calls.changes, changes + 1);
    assertEquals(feed.ids, ["ungrouped-30", "fav", "ungrouped-28"]);
});

Deno.test("a failed decline rejects and leaves the load error, and a later answer works", async () => {
    const { requests, answers, release } = await setup({
        first: pageOf(["1"], undefined),
        count: 1,
    });
    await requests.loadMore();
    answers.reject = () => Promise.reject(new Error("refused"));
    await assertRejects(() => requests.decline("1"), Error, "refused");
    assertEquals(requests.error, undefined);

    await requests.accept("1");
    await release();

    assertEquals([requests.error, requests.ids], [undefined, []]);
});

Deno.test("answering neither sets nor clears the error of a failed load", async () => {
    const { requests, answers } = await setup({ count: 2 });
    answers.list = () => Promise.reject(new Error("down"));
    await requests.loadMore();
    assertEquals(requests.error, "down");

    await requests.accept("1");

    assertEquals(requests.error, "down");
});

Deno.test("answering a request that is pending does nothing", async () => {
    const { requests, calls, answers } = await setup({ first: pageOf(["1"], undefined) });
    answers.authorize = () => new Promise(() => {});

    void requests.accept("1");
    await requests.decline("1");

    assertEquals([calls.authorized, calls.rejected], [["1"], []]);
});

Deno.test("notified counts a follow request and lists its account at the end if loaded", async () => {
    const { requests, store } = await setup({ first: pageOf(["1"], undefined), count: 1 });
    await requests.loadMore();

    requests.notified(notification({ type: "follow_request", account: accountOf("5") }));
    requests.notified(notification({ type: "follow_request", account: accountOf("5") }));

    assertEquals([requests.ids, requests.count], [["1", "5"], 2]);
    assertEquals(store.account("5")?.username, "user5");
});

Deno.test("notified before the list is loaded only counts, and other types do nothing", async () => {
    const { requests, store, calls } = await setup({ count: 1 });

    requests.notified(notification({ type: "follow_request", account: accountOf("5") }));
    const changes = calls.changes;
    requests.notified(notification({ type: "follow", account: accountOf("6") }));

    assertEquals([requests.ids, requests.count, calls.changes], [[], 2, changes]);
    assertEquals(store.account("5"), undefined);
});

Deno.test("every change calls onChange", async () => {
    const { requests, calls, release } = await setup({ first: pageOf(["1"], undefined) });

    await requests.loadMore();
    await settle();
    const loaded = calls.changes;
    const answering = requests.accept("1");
    const asked = calls.changes;
    await answering;
    const answered = calls.changes;
    await release();

    assertEquals(loaded > 0, true);
    assertEquals(asked > loaded, true);
    assertEquals(answered > asked, true);
    assertEquals(calls.changes > answered, true);
});

Deno.test("a page that loads while a request is answered doesn't list it again", async () => {
    const { requests, answers, release } = await setup({
        first: pageOf(["1", "2"], undefined),
        count: 2,
    });
    const list = Promise.withResolvers<Page<Account>>();
    answers.list = () => list.promise;

    const loaded = requests.loadMore();
    await requests.accept("1");
    list.resolve(pageOf(["1", "2"], undefined));
    await loaded;

    assertEquals([requests.ids, requests.count], [["2"], 1]);
    await release();
    assertEquals([requests.ids, requests.count], [["2"], 1]);
});

Deno.test("answering a request that is answered does nothing, until a new request from it", async () => {
    const { requests, calls, release } = await setup({ count: 2 });
    await requests.accept("1");
    await release();

    await requests.accept("1");
    await requests.decline("1");
    assertEquals([calls.authorized, calls.rejected, requests.count], [["1"], [], 1]);
    requests.notified(notification({ type: "follow_request", account: accountOf("1") }));

    assertEquals([requests.outcome("1"), requests.count], [undefined, 2]);
    await requests.decline("1");
    assertEquals([calls.rejected, requests.count, requests.outcome("1")], [["1"], 1, "declined"]);
});

Deno.test("a duplicate live event before the list loads counts once", async () => {
    const { requests } = await setup({ count: 1 });

    requests.notified(notification({ type: "follow_request", account: accountOf("5") }));
    requests.notified(notification({ type: "follow_request", account: accountOf("5") }));

    assertEquals(requests.count, 2);
});

Deno.test("a live event for a listed or already counted account counts once", async () => {
    const { requests } = await setup({ first: pageOf(["1"], undefined), count: 1 });
    requests.notified(notification({ type: "follow_request", account: accountOf("5") }));
    await requests.loadMore();

    requests.notified(notification({ type: "follow_request", account: accountOf("1") }));
    requests.notified(notification({ type: "follow_request", account: accountOf("5") }));

    assertEquals([requests.ids, requests.count], [["1"], 2]);
});

Deno.test("loadMore doesn't list an account twice that was notified after the first page", async () => {
    const { requests } = await setup({ first: pageOf(["1"], pageOf(["2"], undefined)) });
    await requests.loadMore();
    requests.notified(notification({ type: "follow_request", account: accountOf("2") }));

    await requests.loadMore();

    assertEquals(requests.ids, ["1", "2"]);
});

Deno.test("loadMore adds each loaded account to the store", async () => {
    const { requests, store } = await setup({ first: pageOf(["7", "8"], undefined) });

    await requests.loadMore();

    assertEquals([store.account("7")?.username, store.account("8")?.username], ["user7", "user8"]);
});

Deno.test("loadMore when done calls neither list nor next", async () => {
    const calls = { next: 0 };
    const first: Page<Account> = {
        items: [accountOf("1")],
        hasNext: false,
        next: () => {
            calls.next++;
            return Promise.resolve(undefined);
        },
    };
    const { requests, calls: setupCalls } = await setup({ first });
    await requests.loadMore();
    assertEquals(requests.done, true);

    await requests.loadMore();

    assertEquals([setupCalls.lists, calls.next], [1, 0]);
});

Deno.test("a new request from an answered account is counted again", async () => {
    const { requests } = await setup({ count: 1 });
    const request = notification({ type: "follow_request", account: accountOf("1") });
    requests.notified(request);
    await requests.accept("1");
    assertEquals(requests.count, 1);

    requests.notified(request);

    assertEquals(requests.count, 2);
});

Deno.test("notified before the list is loaded calls onChange", async () => {
    const { requests, calls } = await setup({ count: 1 });
    const changes = calls.changes;

    requests.notified(notification({ type: "follow_request", account: accountOf("5") }));

    assertEquals(calls.changes, changes + 1);
});

Deno.test("an answered request stays listed through its hold, and the answer does not wait for it", async () => {
    const { requests, release, holds } = await setup({
        first: pageOf(["1", "2", "3"], undefined),
        count: 3,
    });
    await requests.loadMore();

    await requests.accept("2");
    await requests.decline("1");

    assertEquals([holds.length, requests.ids, requests.count], [2, ["1", "2", "3"], 1]);
    await release(1);
    assertEquals([requests.ids, requests.outcome("1"), requests.outcome("2")], [
        ["2", "3"],
        "declined",
        "accepted",
    ]);
    await release(0);
    assertEquals(requests.ids, ["3"]);
});

Deno.test("a new request during the hold stays listed once, with its notification", async () => {
    const { requests, store, feed, release } = await setup({
        first: pageOf(["1", "2"], undefined),
        count: 2,
    });
    await requests.loadMore();
    await requests.accept("1");

    const again = notification({ id: "50", type: "follow_request", account: accountOf("1") });
    store.addLiveNotification(again, []);
    feed.push("ungrouped-50");
    requests.notified(again);
    assertEquals([requests.ids, requests.count, requests.outcome("1")], [["1", "2"], 2, undefined]);
    await release();

    assertEquals([requests.ids, requests.count], [["1", "2"], 2]);
    assertEquals(feed.ids, ["fav", "ungrouped-28"]);
    assertEquals(feed.incoming, ["ungrouped-50"]);
});

Deno.test("an answer after a new request during the hold has a hold of its own", async () => {
    const { requests, release } = await setup({ first: pageOf(["1", "2"], undefined), count: 2 });
    await requests.loadMore();
    await requests.accept("1");
    requests.notified(notification({ type: "follow_request", account: accountOf("1") }));

    await requests.decline("1");
    await release(0);
    assertEquals([requests.ids, requests.outcome("1"), requests.count], [
        ["1", "2"],
        "declined",
        1,
    ]);
    await release(1);

    assertEquals([requests.ids, requests.count], [["2"], 1]);
});

Deno.test("a hold that ends after a later one for the same account drops nothing more", async () => {
    const { requests, release } = await setup({ first: pageOf(["1", "2"], undefined), count: 2 });
    await requests.loadMore();
    await requests.accept("1");
    requests.notified(notification({ type: "follow_request", account: accountOf("1") }));
    await requests.decline("1");

    await release(1);
    requests.notified(notification({ type: "follow_request", account: accountOf("1") }));
    await release(0);

    assertEquals([requests.ids, requests.count], [["2", "1"], 2]);
});

Deno.test("loadMore during the hold doesn't list the held request twice or bring it back", async () => {
    const { requests, release } = await setup({
        first: pageOf(["1", "2"], pageOf(["1", "3"], undefined)),
        count: 3,
    });
    await requests.loadMore();
    await requests.accept("1");

    await requests.loadMore();
    assertEquals(requests.ids, ["1", "2", "3"]);
    await release();

    assertEquals(requests.ids, ["2", "3"]);
});

Deno.test("a request again from an account that isn't listed is listed once", async () => {
    const { requests, release } = await setup({ first: pageOf(["2"], undefined), count: 1 });
    await requests.loadMore();
    await requests.accept("2");
    requests.notified(notification({ type: "follow_request", account: accountOf("2") }));
    requests.notified(notification({ type: "follow_request", account: accountOf("2") }));
    await release();

    assertEquals([requests.ids, requests.count], [["2"], 1]);
});
