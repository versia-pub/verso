import { assertEquals } from "@std/assert";
import { groupResults, notification, notificationGroup } from "../../api/testing.ts";
import { account } from "../../../../../client-api/testing.ts";
import { settle } from "../../live/testing.ts";
import { Store } from "../../store/store.ts";
import { importRunes } from "../../testing/runes.ts";

const { Notifications } = await importRunes<typeof import("./notifications.ts")>(
    import.meta.resolve("./notifications.ts"),
);

/** A `Notifications` over fakes, with how many markers and counts were asked for and changes made. */
const setup = (count: () => Promise<number> = () => Promise.resolve(2)) => {
    const store = new Store();
    const calls = { markers: 0, counts: 0, changes: 0 };
    const mentions = store.groupFeed("notifications:mentions", () => Promise.reject());
    const notifications = new Notifications({
        markers: {
            get: () => {
                calls.markers++;
                return Promise.resolve({});
            },
            set: () => Promise.resolve({}),
        },
        unreadCount: () => {
            calls.counts++;
            return count();
        },
        followRequests: {
            list: () => Promise.reject(),
            authorize: () => Promise.resolve({}),
            reject: () => Promise.resolve({}),
        },
        store,
        mentions,
        requestCount: 1,
        onChange: () => calls.changes++,
    });

    return { notifications, mentions, calls };
};

Deno.test("start loads the unread count", async () => {
    const { notifications } = setup();

    await notifications.start();

    assertEquals(notifications.unread.count, 2);
});

Deno.test("a live mention or quote refreshes the count and joins the mentions", async () => {
    const { notifications, mentions, calls } = setup();

    notifications.notified(notification({ id: "5", type: "mention", group_key: "x" }));
    notifications.notified(notification({ id: "6", type: "quote", group_key: "y" }));
    await settle();

    assertEquals(mentions.incoming, ["ungrouped-6", "ungrouped-5"]);
    assertEquals(calls.counts > 0, true);
    assertEquals(notifications.unread.count, 2);
});

Deno.test("refreshUnread gets the unread count again, but not the marker", async () => {
    let count = 2;
    const { notifications, calls } = setup(() => Promise.resolve(count));
    await notifications.start();

    count = 7;
    await notifications.refreshUnread();

    assertEquals([calls.markers, calls.counts], [1, 2]);
    assertEquals(notifications.unread.count, 7);
});

Deno.test("a live favourite is not a mention, and a failed refresh lands in the error", async () => {
    const { notifications, mentions } = setup(() => Promise.reject(new Error("offline")));

    notifications.notified(notification({ type: "favourite", group_key: "g" }));
    await settle();

    assertEquals(mentions.incoming, []);
    assertEquals(notifications.unread.error, "offline");
});

Deno.test("a live follow request is counted", () => {
    const { notifications } = setup();

    notifications.notified(notification({ type: "follow_request" }));

    assertEquals(notifications.requests.count, 2);
});

/** A `Notifications` with a separate all-notifications feed holding one follow request group. */
const setupWithFeed = async () => {
    const store = new Store();
    const calls = { authorized: [] as string[], rejected: [] as string[], changes: 0 };
    const requester = { ...account, id: "1", username: "user1" };
    const feed = store.groupFeed(
        "notifications",
        () =>
            Promise.resolve(groupResults({
                accounts: [requester],
                notification_groups: [
                    notificationGroup({
                        group_key: "ungrouped-30",
                        type: "follow_request",
                        most_recent_notification_id: "30",
                        sample_account_ids: ["1"],
                    }),
                ],
            })),
    );
    await feed.loadNewest();
    const mentions = store.groupFeed("notifications:mentions", () => Promise.reject());
    const notifications = new Notifications({
        markers: { get: () => Promise.resolve({}), set: () => Promise.resolve({}) },
        unreadCount: () => Promise.resolve(0),
        followRequests: {
            list: () =>
                Promise.resolve({
                    items: [requester],
                    hasNext: false,
                    next: () => Promise.resolve(undefined),
                }),
            authorize: (id) => {
                calls.authorized.push(id);
                return Promise.resolve({});
            },
            reject: (id) => {
                calls.rejected.push(id);
                return Promise.resolve({});
            },
            hold: () => Promise.resolve(),
        },
        store,
        feed,
        mentions,
        requestCount: 1,
        onChange: () => calls.changes++,
    });

    return { notifications, store, feed, mentions, calls };
};

Deno.test("a live mention joins the mentions feed and not the all-notifications feed", async () => {
    const { notifications, feed, mentions } = await setupWithFeed();

    notifications.notified(notification({ id: "5", type: "mention", group_key: "x" }));
    await settle();

    assertEquals(mentions.incoming, ["ungrouped-5"]);
    assertEquals(feed.incoming, []);
});

Deno.test("accepting a request lists its account from the store and drops its notification", async () => {
    const { notifications, store, feed, calls } = await setupWithFeed();
    await notifications.requests.loadMore();
    assertEquals(store.account("1")?.username, "user1");
    const changes = calls.changes;

    await notifications.requests.accept("1");
    await settle();

    assertEquals([calls.authorized, calls.rejected], [["1"], []]);
    assertEquals(feed.ids, []);
    assertEquals(calls.changes > changes, true);
});

Deno.test("declining a request calls reject and not authorize", async () => {
    const { notifications, calls } = await setupWithFeed();

    await notifications.requests.decline("1");

    assertEquals([calls.authorized, calls.rejected], [[], ["1"]]);
});

Deno.test("a live follow request calls onChange", async () => {
    const { notifications, calls } = await setupWithFeed();
    const changes = calls.changes;

    notifications.notified(
        notification({ type: "follow_request", account: { ...account, id: "7" } }),
    );

    assertEquals(calls.changes, changes + 1);
});
