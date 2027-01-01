import { assertEquals, assertRejects } from "@std/assert";
import { FakeTime } from "@std/testing/time";
import { flushSync } from "svelte";
import { createClient, type NotificationType } from "../../api/mod.ts";
import { groupResults, notification, notificationGroup, relationship } from "../../api/testing.ts";
import { account } from "../../../../../client-api/testing.ts";
import { settle, setup as liveSetup } from "../../live/testing.ts";
import { GROUPED_TYPES } from "../../store/groups.ts";
import { Store } from "../../store/store.ts";
import { importRunes } from "../../testing/runes.ts";

const { NotificationsState } = await importRunes<typeof import("./notifications.svelte.ts")>(
    import.meta.resolve("./notifications.svelte.ts"),
);
const { StoreState } = await importRunes<typeof import("../../store/state.svelte.ts")>(
    import.meta.resolve("../../store/state.svelte.ts"),
);
const { observe } = await importRunes<typeof import("../../testing/root.svelte.ts")>(
    import.meta.resolve("../../testing/root.svelte.ts"),
);

const origin = "https://social.example";

/** What the fake server answers, which a test may change. */
type Server = {
    count: number;
    countFails: boolean;
    marker: string | undefined;
    markFails: boolean;
    /** The newest notification that the client's list has. */
    newest: string;
    /** What catching All up finds, once. */
    missed: string | undefined;
};

const groupAt = (id: string) =>
    notificationGroup({ group_key: `ungrouped-${id}`, most_recent_notification_id: id });

/** A `NotificationsState` on a client with a fake fetch, which records each request as path?query. */
const world = () => {
    const server: Server = {
        count: 2,
        countFails: false,
        marker: "10",
        markFails: false,
        newest: "30",
        missed: undefined,
    };
    const marks: string[] = [];
    const requests: string[] = [];
    const queries: URLSearchParams[] = [];
    const disposers: (() => void)[] = [];

    const fetch = async (input: URL | string | Request, init?: RequestInit): Promise<Response> => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        requests.push(url.pathname + url.search);
        queries.push(url.searchParams);

        if (url.pathname === "/api/v1/markers" && request.method === "POST") {
            const body = await request.json();
            marks.push(body.notifications.last_read_id);

            return server.markFails
                ? Response.json({ error: "refused" }, { status: 422 })
                : Response.json({});
        }

        if (url.pathname === "/api/v1/markers") {
            return Response.json(
                server.marker === undefined ? {} : { notifications: marker(server.marker) },
            );
        }

        if (url.pathname === "/api/v2/notifications/unread_count") {
            return server.countFails
                ? Response.json({ error: "down" }, { status: 500 })
                : Response.json({ count: server.count });
        }

        if (url.pathname === "/api/v2/notifications") {
            // A page after `min_id` has nothing newer.
            return Response.json(groupResults({
                notification_groups: url.searchParams.has("min_id") ? [] : [groupAt(server.newest)],
            }));
        }

        if (url.pathname === "/api/v1/follow_requests") {
            return Response.json([account]);
        }

        if (url.pathname === "/api/v1/follow_requests/1/authorize") {
            return Response.json(relationship({ id: "1" }));
        }

        throw new Error(`Unexpected request: ${url.pathname}`);
    };

    const client = createClient(origin, { token: "token", fetch });
    const store = new StoreState(new Store());
    const all = store.store.groupFeed("notifications", ({ min_id }) => {
        const missed = server.missed;
        if (min_id !== undefined) server.missed = undefined;

        return Promise.resolve(groupResults({
            notification_groups: min_id === undefined
                ? [notificationGroup({
                    group_key: "ungrouped-30",
                    type: "follow_request",
                    most_recent_notification_id: "30",
                    sample_account_ids: ["1"],
                })]
                : missed === undefined
                ? []
                : [groupAt(missed)],
        }));
    });
    const state = new NotificationsState(client, store, all, 1);

    /** Runs `read` in an effect, and gives what it read each time it ran. */
    const watch = <T>(read: () => T): T[] => {
        const { seen, stop } = observe(read);
        disposers.push(stop);
        flushSync();

        return seen;
    };

    return {
        server,
        requests,
        marks,
        queries,
        state,
        watch,
        store,
        [Symbol.dispose]: () => disposers.forEach((dispose) => dispose()),
    };
};

const marker = (id: string) => ({
    last_read_id: id,
    version: 1,
    updated_at: "2026-02-01T00:00:00.000Z",
});

Deno.test("start gets the marker and the unread count", async () => {
    using app = world();

    await app.state.start();

    assertEquals(app.requests.filter((path) => path.startsWith("/api/v1/markers")).length, 1);
    assertEquals(
        app.requests.filter((path) => path.startsWith("/api/v2/notifications/unread_count"))
            .length,
        1,
    );
    assertEquals(app.state.unread.marker, "10");
    assertEquals(app.state.unread.count, 2);
});

Deno.test("an effect reading the unread count reruns when the count arrives", async () => {
    using app = world();
    const seen = app.watch(() => app.state.unread.count);

    await app.state.start();
    flushSync();

    assertEquals(seen, [0, 2]);
});

Deno.test("an effect reading the unread count reruns after refreshUnread", async () => {
    using app = world();
    await app.state.start();
    const seen = app.watch(() => app.state.unread.count);

    app.server.count = 7;
    app.state.refreshUnread();
    await settle();
    flushSync();

    assertEquals(seen, [2, 7]);
});

Deno.test("an effect reading the unread count reruns on a live notification", async () => {
    using app = world();
    await app.state.start();
    const seen = app.watch(() => app.state.unread.count);

    app.server.count = 3;
    app.state.notified(notification({ type: "favourite", group_key: "g" }));
    await settle();
    flushSync();

    assertEquals(seen, [2, 3]);
});

Deno.test("an effect reading the follow request count reruns on a live follow request", () => {
    using app = world();
    const seen = app.watch(() => app.state.requests.count);

    app.state.notified(notification({ type: "follow_request" }));
    flushSync();

    assertEquals(seen, [1, 2]);
});

Deno.test("an effect reading whether the marker loaded doesn't rerun when the count changes", async () => {
    using app = world();
    await app.state.start();
    const seen = app.watch(() => app.state.unread.loaded);

    app.server.count = 7;
    app.state.refreshUnread();
    await settle();
    flushSync();

    assertEquals(seen, [true]);
});

Deno.test("a failed refreshUnread lands in unread.error, which an effect sees", async () => {
    using app = world();
    await app.state.start();
    const seen = app.watch(() => app.state.unread.error);

    app.server.countFails = true;
    app.state.refreshUnread();
    await settle();
    flushSync();

    assertEquals(seen.length, 2);
    assertEquals(seen[0], undefined);
    assertEquals(seen[1]?.includes("down"), true);
    assertEquals(app.state.unread.count, 2);
});

Deno.test("a live mention or quote shows up in the mentions", async () => {
    using app = world();

    app.state.notified(notification({ id: "5", type: "mention", group_key: "x" }));
    app.state.notified(notification({ id: "6", type: "quote", group_key: "y" }));
    await settle();

    assertEquals(app.state.mentions.incoming, ["ungrouped-6", "ungrouped-5"]);
    assertEquals(app.state.all.incoming, []);
});

Deno.test("a live favourite is not in the mentions", async () => {
    using app = world();

    app.state.notified(notification({ id: "6", type: "favourite", group_key: "y" }));
    await settle();

    assertEquals(app.state.mentions.incoming, []);
});

Deno.test("accepting a request lists its account from the store and drops its notification", async () => {
    using time = new FakeTime();
    using app = world();
    await app.state.all.loadNewest();
    await app.state.requests.loadMore();
    assertEquals(app.store.store.account("1")?.username, "alice");
    assertEquals(app.state.all.ids, ["ungrouped-30"]);

    await app.state.requests.accept("1");
    await time.tickAsync(1000);

    assertEquals(app.state.all.ids, []);
});

Deno.test("the mentions feed loads the mention and quote types, grouped as the app groups", async () => {
    using app = world();

    await app.state.mentions.loadNewest();

    const query = app.queries.find((_, index) =>
        app.requests[index].startsWith("/api/v2/notifications?")
    );
    const types = (name: string): string[] => query?.getAll(name) ?? [];
    const asked: NotificationType[] = ["mention", "quote"];

    assertEquals(types("types[]"), asked);
    assertEquals(types("grouped_types[]"), [...GROUPED_TYPES]);
    assertEquals(query?.get("expand_accounts"), "partial_avatars");
    assertEquals(app.state.mentions.ids, ["ungrouped-30"]);
});

Deno.test("keepUpToDate subscribes to the user stream, and its function unsubscribes", async () => {
    using app = world();
    const { live, streams } = liveSetup();
    live.start();
    await settle();

    const stop = app.state.keepUpToDate(live);

    assertEquals(streams[0].sent, ["subscribe user"]);

    stop();

    assertEquals(streams[0].sent, ["subscribe user", "unsubscribe user"]);
});

Deno.test("keepUpToDate has the mentions caught up after a reconnect, and not once stopped", async () => {
    using app = world();
    await app.state.mentions.loadNewest();
    const { live, streams } = liveSetup();
    live.start();
    await settle();
    const stop = app.state.keepUpToDate(live);
    const asked = () => app.requests.filter((path) => path.includes("min_id")).length;

    streams[0].end();
    await settle();
    await settle();

    assertEquals(asked(), 1);

    stop();
    streams[1].end();
    await settle();
    await settle();

    assertEquals(asked(), 1);
});

Deno.test("markAllRead asks for the newest when All never loaded, and marks up to it", async () => {
    using app = world();
    await app.state.start();
    app.server.newest = "40";

    await app.state.markAllRead();

    assertEquals(app.marks, ["40"]);
    assertEquals([app.state.cleared, app.state.unread.count], ["40", 0]);
});

Deno.test("markAllRead marks up to the newest that the feeds hold, shown or held back", async () => {
    using app = world();
    await app.state.start();
    await app.state.all.loadNewest();
    app.server.newest = "50";
    await app.state.mentions.loadNewest();

    await app.state.markAllRead();

    app.server.missed = "60";
    await app.state.all.catchUp();
    assertEquals(app.state.all.incoming, ["ungrouped-60"]);

    await app.state.markAllRead();

    assertEquals(app.marks, ["50", "60"]);
});

Deno.test("a refused markAllRead rejects and takes back what it cleared", async () => {
    using app = world();
    await app.state.start();
    app.server.markFails = true;

    await assertRejects(() => app.state.markAllRead());

    assertEquals([app.state.cleared, app.state.unread.marker], [undefined, "10"]);
});

Deno.test("markAllRead pressed twice at once sends one mark", async () => {
    using app = world();
    await app.state.start();

    await Promise.all([app.state.markAllRead(), app.state.markAllRead()]);

    assertEquals(app.marks, ["30"]);
});

Deno.test("markAllRead with everything read sends nothing and still clears", async () => {
    using app = world();
    app.server.marker = "30";
    await app.state.start();

    await app.state.markAllRead();

    assertEquals(app.marks, []);
    assertEquals(app.state.cleared, "30");
});
