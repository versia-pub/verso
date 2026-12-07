import { assertEquals } from "@std/assert";
import { notification, status } from "../api/testing.ts";
import { Store } from "../store/store.ts";
import { Live } from "./live.ts";
import { emptyFeed, FakeStream, feedOf, settle, setup, update } from "./testing.ts";

Deno.test("an update adds the status to the store and the feed of its stream", async () => {
    const { live, store, streams } = setup();
    const home = emptyFeed(store, "home");
    const other = emptyFeed(store, "other");
    live.subscribe({ stream: "user" }, { statuses: home });
    live.subscribe({ stream: "public" }, { statuses: other });
    live.start();
    await settle();

    streams[0]?.push(update("7", "user"));
    await settle();

    assertEquals(store.status("7")?.id, "7");
    assertEquals(home.incoming, ["7"]);
    assertEquals(other.incoming, []);
    live.close();
});

Deno.test("a status update changes the status in the store and adds it to no feed", async () => {
    const { live, store, streams } = setup();
    const home = emptyFeed(store);
    live.subscribe({ stream: "user" }, { statuses: home });
    live.start();
    await settle();

    streams[0]?.push({
        event: "status.update",
        stream: ["user"],
        status: status({ id: "7", content: "<p>Edited</p>" }),
    });
    await settle();

    assertEquals(store.status("7")?.content, "<p>Edited</p>");
    assertEquals(home.incoming, []);
    live.close();
});

Deno.test("a delete drops the status from the store and the feeds", async () => {
    const { live, store, streams } = setup();
    const { feed } = await feedOf(store, "home", "status");
    live.subscribe({ stream: "user" }, { statuses: feed });
    live.start();
    await settle();

    streams[0]?.push({ event: "delete", stream: ["user"], id: "1" });
    await settle();

    assertEquals(store.status("1"), undefined);
    assertEquals(feed.ids, []);
    live.close();
});

Deno.test("a notification is added to the store and the notifications feed of its stream", async () => {
    const { live, store, streams } = setup();
    const feed = store.notificationFeed("notifications", () => Promise.resolve([]));
    const statuses = emptyFeed(store);
    live.subscribe({ stream: "user" }, { statuses, notifications: feed });
    live.start();
    await settle();

    streams[0]?.push({
        event: "notification",
        stream: ["user"],
        notification: notification({ id: "9" }),
    });
    await settle();

    assertEquals(store.notification("9")?.id, "9");
    assertEquals(feed.incoming, ["9"]);
    assertEquals(statuses.incoming, []);
    live.close();
});

Deno.test("changed filters mark every feed stale", async () => {
    const { live, store, streams } = setup();
    const home = emptyFeed(store, "home");
    const hashtag = emptyFeed(store, "tag");
    const notifications = store.notificationFeed("notifications", () => Promise.resolve([]));
    live.subscribe({ stream: "user" }, { statuses: home, notifications });
    live.subscribe({ stream: "hashtag", tag: "cats" }, { statuses: hashtag });
    live.start();
    await settle();

    streams[0]?.push({ event: "filters_changed", stream: ["user"] });
    await settle();

    assertEquals([home.stale, hashtag.stale, notifications.stale], [true, true, true]);
    live.close();
});

Deno.test("a refused subscription is kept as the error, and the connection stays open", async () => {
    const { live, streams } = setup();
    live.start();
    await settle();

    streams[0]?.push({ event: "error", error: "Not allowed", status: 401 });
    await settle();

    assertEquals(live.state, "open");
    assertEquals(live.error, "Not allowed");
    assertEquals(streams[0]?.closes, 0);
    live.close();
});

Deno.test("events that v1 doesn't use change nothing", async () => {
    const { live, store, streams } = setup();
    const home = emptyFeed(store);
    live.subscribe({ stream: "user" }, { statuses: home });
    live.start();
    await settle();

    streams[0]?.push({ event: "notifications_merged", stream: ["user"] });
    streams[0]?.push({ event: "unknown", stream: ["user"], name: "other", payload: "" });
    await settle();

    assertEquals(live.state, "open");
    assertEquals(live.error, undefined);
    assertEquals(home.stale, false);
    live.close();
});

Deno.test("a hashtag's events reach its feed whatever the case of the tag", async () => {
    const { live, store, streams } = setup();
    const feed = emptyFeed(store);
    live.subscribe({ stream: "hashtag", tag: "Cats" }, { statuses: feed });
    live.start();
    await settle();

    streams[0]?.push(update("7", "hashtag", "cats"));
    await settle();

    assertEquals(feed.incoming, ["7"]);
    live.close();
});

Deno.test("a list's events reach the feed of that list only", async () => {
    const { live, store, streams } = setup();
    const one = emptyFeed(store, "one");
    const two = emptyFeed(store, "two");
    live.subscribe({ stream: "list", list: "1" }, { statuses: one });
    live.subscribe({ stream: "list", list: "2" }, { statuses: two });
    live.start();
    await settle();

    streams[0]?.push(update("7", "list", "2"));
    await settle();

    assertEquals(one.incoming, []);
    assertEquals(two.incoming, ["7"]);
    live.close();
});

Deno.test("an event of a stream with no feed is still added to the store", async () => {
    const { live, store, streams } = setup();
    const home = emptyFeed(store);
    live.subscribe({ stream: "user" }, { statuses: home });
    live.start();
    await settle();

    streams[0]?.push(update("7", "public"));
    await settle();

    assertEquals(store.status("7")?.id, "7");
    assertEquals(home.incoming, []);
    live.close();
});

Deno.test("two subscribers to a stream subscribe once, and the last to leave unsubscribes", async () => {
    const { live, store, streams } = setup();
    live.start();
    await settle();
    const first = emptyFeed(store, "first");
    const second = emptyFeed(store, "second");

    const leaveFirst = live.subscribe({ stream: "hashtag", tag: "cats" }, { statuses: first });
    const leaveSecond = live.subscribe({ stream: "hashtag", tag: "Cats" }, { statuses: second });
    streams[0]?.push(update("7", "hashtag", "cats"));
    await settle();

    assertEquals(streams[0]?.sent, ["subscribe hashtag cats"]);
    assertEquals([first.incoming, second.incoming], [["7"], ["7"]]);

    leaveFirst();
    leaveFirst();

    assertEquals(streams[0]?.sent, ["subscribe hashtag cats"]);

    leaveSecond();

    assertEquals(streams[0]?.sent, ["subscribe hashtag cats", "unsubscribe hashtag cats"]);

    leaveSecond();

    assertEquals(streams[0]?.sent.length, 2);
    live.close();
});

Deno.test("a feed registered twice on a stream gets each event once", async () => {
    const { live, store, streams } = setup();
    const feed = emptyFeed(store);
    live.subscribe({ stream: "user" }, { statuses: feed });
    live.subscribe({ stream: "user" }, { statuses: feed });
    live.start();
    await settle();

    streams[0]?.push(update("7", "user"));
    await settle();

    assertEquals(feed.incoming, ["7"]);
    live.close();
});

Deno.test("subscriptions made before the connection are given to connect, not sent", async () => {
    const { live, streams, connects } = setup();
    live.subscribe({ stream: "user" });
    live.subscribe({ stream: "hashtag", tag: "cats" });

    live.start();
    await settle();

    assertEquals(connects, [[{ stream: "user" }, { stream: "hashtag", tag: "cats" }]]);
    assertEquals(streams[0]?.sent, []);
    live.close();
});

Deno.test("subscriptions made while connecting are sent once connected", async () => {
    const stream = new FakeStream();
    let open: (stream: FakeStream) => void = () => {};
    const live = new Live({
        connect: () => new Promise((resolve) => open = resolve),
        store: new Store(),
        sleep: () => Promise.resolve(),
        onChange: () => {},
    });
    const gone = live.subscribe({ stream: "public" });
    live.start();
    await settle();

    live.subscribe({ stream: "user" });
    gone();
    open(stream);
    await settle();

    assertEquals(stream.sent, ["subscribe user", "unsubscribe public"]);
    live.close();
});

Deno.test("a store that throws on an event is kept as the error, and the connection stays open", async () => {
    class Throwing extends Store {
        override addStatus(...args: Parameters<Store["addStatus"]>): string {
            if (args[0].id === "bad") throw new Error("Unknown account");

            return super.addStatus(...args);
        }
    }
    const { live, store, streams, connects } = setup([], () => 1, new Throwing());
    live.start();
    await settle();

    streams[0]?.push(update("bad", "user"));
    streams[0]?.push(update("7", "user"));
    await settle();

    assertEquals(live.error, "Unknown account");
    assertEquals(live.state, "open");
    assertEquals(store.status("7")?.id, "7");
    assertEquals(streams[0]?.closes, 0);
    assertEquals(connects.length, 1);
    live.close();
});

Deno.test("starting twice connects once", async () => {
    const { live, connects } = setup();

    live.start();
    live.start();
    await settle();

    assertEquals(connects.length, 1);
    live.close();
});

Deno.test("closing twice reports closed once and closes the stream once", async () => {
    const { live, streams, changes } = setup();
    live.start();
    await settle();

    live.close();
    live.close();
    await settle();

    assertEquals(changes.filter(({ state }) => state === "closed").length, 1);
    assertEquals(streams[0]?.closes, 1);
});
