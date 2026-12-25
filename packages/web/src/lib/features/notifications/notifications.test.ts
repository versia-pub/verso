import { assertEquals } from "@std/assert";
import { groupResults, notification, notificationGroup } from "../../api/testing.ts";
import { account } from "../../../../../client-api/testing.ts";
import { settle } from "../../live/testing.ts";
import { Store } from "../../store/store.ts";
import { importRunes } from "../../testing/runes.ts";

const { Notifications } = await importRunes<typeof import("./notifications.ts")>(
    import.meta.resolve("./notifications.ts"),
);

/** A `Notifications` with a separate all-notifications feed holding one follow request group. */
const setup = async () => {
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
    const { notifications, feed, mentions } = await setup();

    notifications.notified(notification({ id: "5", type: "mention", group_key: "x" }));
    await settle();

    assertEquals(mentions.incoming, ["ungrouped-5"]);
    assertEquals(feed.incoming, []);
});

Deno.test("accepting a request lists its account from the store and drops its notification", async () => {
    const { notifications, store, feed, calls } = await setup();
    await notifications.requests.loadMore();
    assertEquals(store.account("1")?.username, "user1");
    const changes = calls.changes;

    await notifications.requests.accept("1");
    await settle();

    assertEquals([calls.authorized, calls.rejected], [["1"], []]);
    assertEquals(feed.ids, []);
    assertEquals(calls.changes > changes, true);
});
