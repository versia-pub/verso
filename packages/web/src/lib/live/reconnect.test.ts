import { assert, assertEquals } from "@std/assert";
import type { PageQuery } from "../api/mod.ts";
import { groupResults, notificationGroup } from "../api/testing.ts";
import { Store } from "../store/store.ts";
import { importRunes } from "../testing/runes.ts";
import { FakeStream, feedOf, Live, settle, setup } from "./testing.ts";

const { observe } = await importRunes<typeof import("../testing/root.svelte.ts")>(
    import.meta.resolve("../testing/root.svelte.ts"),
);

Deno.test("the connection is reconnected after the stream ends, with every current subscription", async () => {
    const { live, streams, connects } = setup();
    const states = observe(() => live.state);
    live.subscribe({ stream: "user" });
    live.start();
    await settle();
    live.subscribe({ stream: "hashtag", tag: "cats" });

    streams[0]?.end();
    await settle();

    assertEquals(streams.length, 2);
    assertEquals(connects[1], [{ stream: "user" }, { stream: "hashtag", tag: "cats" }]);
    assertEquals(states.seen, ["connecting", "open", "reconnecting", "open"]);
    states.stop();
    live.close();
});

Deno.test("reconnects wait 1 s, then twice as long up to 60 s, and start again after 30 s open", async () => {
    const { live, streams, delays, clock } = setup(Array(8).fill("fail"));

    live.start();
    await settle();

    assertEquals(delays, [1000, 2000, 4000, 8000, 16_000, 32_000, 60_000, 60_000]);

    clock.now += 30_000;
    streams[0]?.end();
    await settle();

    assertEquals(delays.at(-1), 1000);
    live.close();
});

Deno.test("a connection that ends at once makes the next reconnect wait longer", async () => {
    const { live, streams, delays } = setup(["fail"]);
    live.start();
    await settle();

    streams[0]?.end();
    await settle();

    assertEquals(delays, [1000, 2000]);
    live.close();
});

Deno.test("reconnects wait a random share of the delay, from half of it up to all", async () => {
    const half = setup(["fail"], () => 0);
    half.live.start();
    await settle();

    const most = setup(["fail"], () => 0.5);
    most.live.start();
    await settle();

    assertEquals(half.delays, [500]);
    assertEquals(most.delays, [750]);
    half.live.close();
    most.live.close();
});

Deno.test("a failed connect is kept as the error and tried again, and a connect clears it", async () => {
    const { live, connects } = setup(["fail", "fail"]);
    const { seen, stop } = observe(() => [live.state, live.error]);

    live.start();
    await settle();

    assertEquals(connects.length, 3);
    assert(seen.some(([state, error]) => state === "reconnecting" && error === "refused"));
    assertEquals([live.state, live.error], ["open", undefined]);
    stop();
    live.close();
});

Deno.test("a stream that fails while iterated is closed and reconnected", async () => {
    const { live, streams } = setup();
    const { seen, stop } = observe(() => [live.state, live.error]);
    live.start();
    await settle();

    streams[0]?.fail(new Error("Not a streaming event"));
    await settle();

    assertEquals(streams.length, 2);
    assert(
        seen.some(([state, error]) =>
            state === "reconnecting" && error === "Not a streaming event"
        ),
    );
    assertEquals(live.error, undefined);
    assertEquals(streams[0]?.closes, 1);
    stop();
    live.close();
});

Deno.test("every feed catches up each time the connection opens", async () => {
    const { live, store, streams } = setup();
    const home = await feedOf(store, "home", "status");
    const notifications = await feedOf(store, "notifications", "group");
    live.subscribe({ stream: "user" }, { statuses: home.feed, notifications: notifications.feed });
    live.start();
    await settle();

    assertEquals(home.queries, [{ min_id: "1" }]);
    assertEquals(notifications.queries, [{ min_id: "5" }]);

    streams[0]?.end();
    await settle();

    assertEquals(home.queries, [{ min_id: "1" }, { min_id: "1" }]);
    assertEquals(notifications.queries, [{ min_id: "5" }, { min_id: "5" }]);
    live.close();
});

Deno.test("a pushed feed catches up as the connection opens, and one that was never loaded does nothing", async () => {
    const { live, store } = setup();
    const loaded = await feedOf(store, "mentions", "group");
    const never = store.groupFeed("never", () => Promise.reject(new Error("not asked")));
    live.subscribe({ stream: "user" }, { pushed: loaded.feed });
    live.subscribe({ stream: "user" }, { pushed: never });
    live.start();
    await settle();

    assertEquals(loaded.queries, [{ min_id: "5" }]);
    assertEquals(never.error, undefined);
    assertEquals(live.error, undefined);
    live.close();
});

Deno.test("a mention pushed while the catch-up runs shows once", async () => {
    const { live, store, streams } = setup();
    let release = () => {};
    let page = 0;
    const asked: PageQuery[] = [];
    const feed = store.groupFeed("mentions", async (query) => {
        asked.push(query);
        if (page++ === 0) {
            return groupResults({ notification_groups: [notificationGroup({ group_key: "g1" })] });
        }
        await new Promise<void>((resolve) => release = resolve);

        return groupResults({
            notification_groups: page === 2
                ? [notificationGroup({ group_key: "g2", most_recent_notification_id: "30" })]
                : [],
        });
    });
    await feed.loadNewest();
    live.subscribe({ stream: "user" }, { pushed: feed });
    live.start();
    await settle();

    streams[0]?.end();
    await settle();
    feed.push("g2");
    release();
    await settle();
    release();
    await settle();

    assertEquals(asked.slice(1).map(({ min_id }) => min_id !== undefined), [true, true]);
    assertEquals(feed.incoming, ["g2"]);
    live.close();
});

Deno.test("onOpen is called each time the connection opens", async () => {
    let calls = 0;
    const { live, streams } = setup([], () => 1, new Store(), undefined, undefined, () => calls++);
    live.start();
    await settle();

    assertEquals(calls, 1);

    streams[0]?.end();
    await settle();

    assertEquals(calls, 2);
    live.close();
});

Deno.test("a catch up that rejects is kept as the error and the connection stays open", async () => {
    const { live, store } = setup();
    const { feed } = await feedOf(store, "home", "status");
    feed.catchUp = () => Promise.reject(new Error("broke"));
    live.subscribe({ stream: "user" }, { statuses: feed });

    live.start();
    await settle();

    assertEquals([live.state, live.error], ["open", "broke"]);
    live.close();
});

Deno.test("an onOpen that throws is kept as the error and the connection stays open", async () => {
    const { live, streams } = setup([], () => 1, new Store(), undefined, undefined, () => {
        throw new Error("broke");
    });
    live.start();
    await settle();

    streams[0]?.end();
    await settle();

    assertEquals(streams.length, 2);
    assertEquals(live.state, "open");
    assertEquals(live.error, "broke");
    live.close();
});

/** A `Live` whose connects follow `plan`, then succeed, and whose waits end only when woken. */
const sleepy = (plan: "fail"[]) => {
    const connects: number[] = [];
    const delays: number[] = [];
    const live = new Live({
        connect: () => {
            connects.push(connects.length);
            if (plan.shift() === "fail") return Promise.reject(new Error("refused"));

            return Promise.resolve(new FakeStream());
        },
        store: new Store(),
        sleep: (ms) => {
            delays.push(ms);
            return new Promise(() => {});
        },
        random: () => 1,
    });

    return { live, connects, delays };
};

Deno.test("waking while waiting to reconnect connects at once and starts the delays again", async () => {
    const { live, connects, delays } = sleepy(["fail", "fail"]);
    live.start();
    await settle();

    live.wake();
    await settle();

    assertEquals([connects.length, delays], [2, [1000, 1000]]);

    live.wake();
    await settle();

    assertEquals([connects.length, live.state], [3, "open"]);
    live.close();
});

Deno.test("waking while connected does nothing", async () => {
    const { live, connects } = sleepy([]);
    live.start();
    await settle();

    live.wake();
    await settle();

    assertEquals([connects.length, live.state], [1, "open"]);
    live.close();
});

Deno.test("waking after a reconnect leaves the delays where they were", async () => {
    const { live, streams, delays } = setup(["fail"]);
    live.start();
    await settle();

    live.wake();
    streams[0]?.end();
    await settle();

    assertEquals(delays, [1000, 2000]);
    live.close();
});

Deno.test("closing closes the stream and stops reconnecting", async () => {
    const { live, streams, connects, delays } = setup();
    live.start();
    await settle();

    live.close();
    await settle();

    assertEquals(streams[0]?.closes, 1);
    assertEquals(live.state, "closed");
    assertEquals(connects.length, 1);
    assertEquals(delays, []);
});

Deno.test("closing while connecting closes the stream that connects and doesn't use it", async () => {
    const stream = new FakeStream();
    let open: (stream: FakeStream) => void = () => {};
    const live = new Live({
        connect: () => new Promise((resolve) => open = resolve),
        store: new Store(),
        sleep: () => Promise.resolve(),
    });
    live.start();
    await settle();

    live.close();
    open(stream);
    await settle();

    assertEquals(stream.closes, 1);
    assertEquals(live.state, "closed");
});
