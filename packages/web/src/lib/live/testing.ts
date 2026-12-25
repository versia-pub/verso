/**
 * A fake stream and a `Live` set up on it, for the tests of `Live`.
 * @module
 */
import type { Closed, PageQuery, StreamEvent, Subscription } from "../api/mod.ts";
import { groupResults, notificationGroup, status } from "../api/testing.ts";
import type { Feed } from "../store/feed.ts";
import { Store } from "../store/store.ts";
import { importRunes } from "../testing/runes.ts";
import type { LiveContext, LiveStream } from "./live.svelte.ts";

export const { Live } = await importRunes<typeof import("./live.svelte.ts")>(
    import.meta.resolve("./live.svelte.ts"),
);

/** Lets what a `Live` started run until it waits for the stream. */
export const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

export class FakeStream implements LiveStream {
    /** The messages sent, like `subscribe hashtag cats`. */
    readonly sent: string[] = [];
    closes = 0;
    readonly closed: Promise<Closed>;
    readonly #events: ReadableStream<StreamEvent>;
    #controller!: ReadableStreamDefaultController<StreamEvent>;
    #resolve!: (closed: Closed) => void;
    #ended = false;

    constructor() {
        this.#events = new ReadableStream({
            start: (controller) => void (this.#controller = controller),
        });
        this.closed = new Promise((resolve) => this.#resolve = resolve);
    }

    subscribe(subscription: Subscription): void {
        this.sent.push(`subscribe ${describe(subscription)}`);
    }

    unsubscribe(subscription: Subscription): void {
        this.sent.push(`unsubscribe ${describe(subscription)}`);
    }

    close(): Promise<Closed> {
        this.closes++;
        this.end();

        return this.closed;
    }

    push(event: StreamEvent): void {
        this.#controller.enqueue(event);
    }

    /** Ends the iteration, as a closed WebSocket does. */
    end(): void {
        if (this.#ended) return;
        this.#ended = true;
        this.#controller.close();
        this.#resolve({ code: 1006, reason: "" });
    }

    /** Ends the iteration with `error`. */
    fail(error: Error): void {
        this.#ended = true;
        this.#controller.error(error);
        this.#resolve({ code: 1003, reason: "" });
    }

    [Symbol.asyncIterator](): AsyncIterator<StreamEvent> {
        return this.#events[Symbol.asyncIterator]();
    }
}

const describe = ({ stream, tag, list }: Subscription): string =>
    [stream, tag ?? list].filter((part) => part !== undefined).join(" ");

type Setup = {
    live: InstanceType<typeof Live>;
    store: Store;
    streams: FakeStream[];
    connects: (readonly Subscription[])[];
    delays: number[];
    clock: { now: number };
};

/** A `Live` whose connects follow `plan`, one entry each, and succeed once it is used up. */
export const setup = (
    plan: ("fail" | "ok")[] = [],
    random = () => 1,
    store = new Store(),
    fetchGroup?: LiveContext["fetchGroup"],
    onNotification?: LiveContext["onNotification"],
    onOpen?: LiveContext["onOpen"],
): Setup => {
    const streams: FakeStream[] = [];
    const connects: (readonly Subscription[])[] = [];
    const delays: number[] = [];
    const clock = { now: 0 };
    const live = new Live({
        connect: (subscriptions) => {
            connects.push(subscriptions);
            if (plan.shift() === "fail") return Promise.reject(new Error("refused"));

            const stream = new FakeStream();
            streams.push(stream);

            return Promise.resolve(stream);
        },
        store,
        ...(fetchGroup === undefined ? {} : { fetchGroup }),
        ...(onNotification === undefined ? {} : { onNotification }),
        ...(onOpen === undefined ? {} : { onOpen }),
        sleep: (ms) => {
            delays.push(ms);
            return Promise.resolve();
        },
        random,
        now: () => clock.now,
    });

    return { live, store, streams, connects, delays, clock };
};

/** A feed of `store` with one status or notification group, and the queries its loads were given. */
export const feedOf = async (
    store: Store,
    name: string,
    kind: "status" | "group",
): Promise<{ feed: Feed; queries: PageQuery[] }> => {
    const queries: PageQuery[] = [];
    const first = (query: PageQuery) => {
        queries.push(query);
        return query.min_id === undefined;
    };
    const feed = kind === "status"
        ? store.feed(name, (query) => Promise.resolve(first(query) ? [status({ id: "1" })] : []))
        : store.groupFeed(
            name,
            (query) =>
                Promise.resolve(groupResults({
                    notification_groups: first(query)
                        ? [notificationGroup({ most_recent_notification_id: "5" })]
                        : [],
                })),
        );
    await feed.loadNewest();
    queries.length = 0;

    return { feed, queries };
};

export const emptyFeed = (store: Store, name = "home"): Feed =>
    store.feed(name, () => Promise.resolve([]));

export const update = (id: string, ...stream: string[]): StreamEvent => ({
    event: "update",
    stream,
    status: status({ id }),
});
