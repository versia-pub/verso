/**
 * One WebSocket to the streaming API for a signed-in account, kept open, that puts what it hears
 * into the store and onto the feeds that asked for it.
 * @module
 */
import type {
    GroupedNotificationsResults,
    Notification,
    Status,
    Stream,
    StreamEvent,
    Subscription,
} from "../api/mod.ts";
import { messageOf } from "../errors.ts";
import { wait } from "../session/context.ts";
import type { Feed } from "../store/feed.ts";
import { GROUPED_TYPES } from "../store/groups.ts";
import type { Store } from "../store/store.ts";

/** The part of a `Stream` that `Live` uses, so tests can pass a fake. */
export type LiveStream =
    & Pick<Stream, "subscribe" | "unsubscribe" | "close" | "closed">
    & AsyncIterable<StreamEvent>;

export type ConnectionState = "connecting" | "open" | "reconnecting" | "closed";

/** What the UI reads of the connection at one moment. */
export type LiveSnapshot = {
    readonly state: ConnectionState;
    /** The message of the last failure or refused subscription, until the next connect. */
    readonly error: string | undefined;
};

/** What `Live` works with. */
export type LiveContext = {
    /** Opens the WebSocket with `subscriptions` subscribed to. */
    readonly connect: (subscriptions: readonly Subscription[]) => Promise<LiveStream>;
    readonly store: Store;
    /**
     * Gets the group `key`, with the count a live notification that made it can't know. Without
     * it, a group that arrives live has only that notification until its page loads.
     */
    readonly fetchGroup?: (key: string) => Promise<GroupedNotificationsResults>;
    /** A promise to hold a new status back from the feeds until, or `undefined` to add it now. */
    readonly delay?: (status: Status) => Promise<void> | undefined;
    /** Waits `ms` milliseconds, so tests don't. Defaults to `wait`. */
    readonly sleep?: (ms: number) => Promise<void>;
    /** Gives a number from 0 up to 1 to spread out reconnects. Defaults to `Math.random`. */
    readonly random?: () => number;
    /** The time in milliseconds, to tell how long a connection lasted. Defaults to `Date.now`. */
    readonly now?: () => number;
    /** Called with each notification that was new to the store, after it is merged in. */
    readonly onNotification?: (notification: Notification) => void;
    /** Called each time the connection opens, as what came before it was missed. */
    readonly onOpen?: () => void;
    readonly onChange: (snapshot: LiveSnapshot) => void;
};

/** The feeds of a subscription that its events are added to. */
export type LiveFeeds = {
    readonly statuses?: Feed;
    readonly notifications?: Feed;
    /** A feed that is caught up and marked stale with the others, but whose owner pushes to it. */
    readonly pushed?: Feed;
};

type Entry = {
    readonly subscription: Subscription;
    /** What each caller that subscribed to the stream registered. */
    readonly holders: Set<LiveFeeds>;
};

const FIRST_DELAY = 1000;
const MAX_DELAY = 60_000;
/** How long a connection must last before reconnects start again from the first delay. */
const STEADY = 30_000;

/** Names a stream the same way for a subscription and for an event. Hashtags have no case. */
const keyOf = ([name = "", argument]: readonly (string | undefined)[]): string =>
    argument === undefined
        ? name
        : `${name} ${name.startsWith("hashtag") ? argument.toLowerCase() : argument}`;

/** The connection to the streaming API, which reconnects until `close` is called. */
export class Live {
    readonly #context: LiveContext;
    readonly #sleep: (ms: number) => Promise<void>;
    readonly #random: () => number;
    readonly #now: () => number;
    readonly #entries = new Map<string, Entry>();
    #state: ConnectionState = "connecting";
    #error: string | undefined;
    /** The open WebSocket, if there is one. */
    #stream: LiveStream | undefined;
    #started = false;
    #closed = false;
    /** The failed connects and ended streams since a connection last held steady. */
    #failures = 0;
    /** Ends the wait before a reconnect, while there is one. */
    #wake: (() => void) | undefined;

    constructor(context: LiveContext) {
        this.#context = context;
        this.#sleep = context.sleep ?? wait;
        this.#random = context.random ?? Math.random;
        this.#now = context.now ?? Date.now;
    }

    get state(): ConnectionState {
        return this.#state;
    }

    get error(): string | undefined {
        return this.#error;
    }

    /** Connects with every current subscription, and reconnects when the connection ends. */
    start(): void {
        if (this.#started) return;
        this.#started = true;

        this.#run().catch((error) => this.#fail(error));
    }

    /** Closes the WebSocket and stops reconnecting for good. */
    close(): void {
        if (this.#closed) return;
        this.#closed = true;
        this.#state = "closed";
        this.#changed();

        const stream = this.#stream;
        this.#stream = undefined;
        if (stream !== undefined) this.#end(stream);
    }

    /**
     * Reconnects at once, with the delays started again, if waiting to reconnect. For when the
     * network or the page comes back.
     */
    wake(): void {
        if (this.#wake === undefined) return;

        this.#failures = 0;
        this.#wake();
    }

    /**
     * Subscribes to a stream and adds what arrives in it to `feeds`. A stream that several callers
     * subscribed to is subscribed to once. Returns the function that undoes this.
     */
    subscribe(subscription: Subscription, feeds: LiveFeeds = {}): () => void {
        const key = keyOf([subscription.stream, subscription.tag ?? subscription.list]);
        const existing = this.#entries.get(key);
        const entry = existing ?? { subscription, holders: new Set<LiveFeeds>() };
        const holder = { ...feeds };

        entry.holders.add(holder);
        if (existing === undefined) {
            this.#entries.set(key, entry);
            this.#send((stream) => stream.subscribe(subscription));
        }

        return () => {
            if (!entry.holders.delete(holder) || entry.holders.size > 0) return;

            this.#entries.delete(key);
            this.#send((stream) => stream.unsubscribe(entry.subscription));
        };
    }

    async #run(): Promise<void> {
        while (!this.#closed) {
            const stream = await this.#open();

            if (stream !== undefined) {
                const opened = this.#now();
                await this.#listen(stream);
                this.#stream = undefined;
                // A server that closes each connection at once, as past its limit, isn't hammered.
                if (this.#now() - opened >= STEADY) this.#failures = 0;
            }
            if (this.#closed) return;

            this.#state = "reconnecting";
            this.#changed();
            await this.#backoff();
        }
    }

    /** Connects, or gives `undefined` having kept why it couldn't. */
    async #open(): Promise<LiveStream | undefined> {
        const sent = new Map(
            [...this.#entries].map(([key, { subscription }]) => [key, subscription]),
        );
        let stream: LiveStream;

        try {
            stream = await this.#context.connect([...sent.values()]);
        } catch (error) {
            this.#error = messageOf(error);
            return undefined;
        }

        if (this.#closed) {
            this.#end(stream);
            return undefined;
        }

        this.#stream = stream;
        this.#error = undefined;
        this.#state = "open";

        // Streams subscribed to or left while connecting.
        for (const [key, { subscription }] of this.#entries) {
            if (!sent.has(key)) this.#send((open) => open.subscribe(subscription));
        }
        for (const [key, subscription] of sent) {
            if (!this.#entries.has(key)) this.#send((open) => open.unsubscribe(subscription));
        }

        // A page loaded before the first connect can be older than the subscription too.
        for (const feed of this.#feeds()) {
            feed.catchUp().catch((error) => this.#fail(error));
        }

        try {
            this.#context.onOpen?.();
        } catch (error) {
            this.#fail(error);
        }

        this.#changed();

        return stream;
    }

    /** Handles the events until the stream ends or fails, and closes it unless `close` did. */
    async #listen(stream: LiveStream): Promise<void> {
        try {
            for await (const event of stream) {
                try {
                    this.#handle(event);
                } catch (error) {
                    this.#fail(error);
                }
            }
        } catch (error) {
            this.#error = messageOf(error);
        }

        if (!this.#closed) this.#end(stream);
    }

    async #backoff(): Promise<void> {
        const jitter = 0.5 + this.#random() / 2;
        const delay = Math.min(FIRST_DELAY * 2 ** this.#failures, MAX_DELAY) * jitter;
        this.#failures++;

        try {
            await Promise.race([
                this.#sleep(delay),
                new Promise<void>((resolve) => this.#wake = resolve),
            ]);
        } finally {
            this.#wake = undefined;
        }
    }

    #handle(event: StreamEvent): void {
        const { store } = this.#context;

        switch (event.event) {
            case "update":
                this.#addUpdate(event.status, event.stream);
                break;
            case "status.update":
                store.addStatus(event.status);
                break;
            case "delete":
                store.removeStatus(event.id);
                break;
            case "notification": {
                const added = store.addLiveNotification(event.notification, GROUPED_TYPES);
                if (added === undefined) break;

                for (const feed of this.#routed(event.stream, "notifications")) {
                    feed.push(added.key);
                }
                if (added.created && !added.key.startsWith("ungrouped-")) {
                    this.#loadGroup(added.key);
                }
                this.#context.onNotification?.(event.notification);
                break;
            }
            case "filters_changed":
                for (const feed of this.#feeds()) feed.markStale();
                break;
            case "error":
                this.#fail(event.error);
                break;
            default:
                // Conversations, announcements and merged notifications aren't in v1.
                break;
        }
    }

    #addUpdate(status: Status, stream: readonly string[]): void {
        const { store, delay } = this.#context;
        const id = store.addStatus(status);
        const push = (): void => {
            for (const feed of this.#routed(stream, "statuses")) feed.push(id);
        };

        const held = delay?.(status);
        if (held === undefined) {
            push();

            return;
        }

        held.then(() => {
            if (!this.#closed && store.status(id) !== undefined) push();
        }).catch((error) => this.#fail(error));
    }

    /** Replaces the group `key`, made from one notification, with the server's. */
    #loadGroup(key: string): void {
        const { fetchGroup, store } = this.#context;
        if (fetchGroup === undefined) return;

        fetchGroup(key).then((results) => store.addGroups(results)).catch((error) =>
            this.#fail(error)
        );
    }

    /** The feeds of one kind that asked for the stream an event came in. */
    #routed(stream: readonly string[], kind: keyof LiveFeeds): Set<Feed> {
        const feeds = new Set<Feed>();

        for (const holder of this.#entries.get(keyOf(stream))?.holders ?? []) {
            const feed = holder[kind];
            if (feed !== undefined) feeds.add(feed);
        }

        return feeds;
    }

    #feeds(): Set<Feed> {
        const feeds = new Set<Feed>();

        for (const { holders } of this.#entries.values()) {
            for (const { statuses, notifications, pushed } of holders) {
                if (statuses !== undefined) feeds.add(statuses);
                if (notifications !== undefined) feeds.add(notifications);
                if (pushed !== undefined) feeds.add(pushed);
            }
        }

        return feeds;
    }

    /** Runs `send` on the open WebSocket, if there is one. */
    #send(send: (stream: LiveStream) => void): void {
        if (this.#stream === undefined) return;

        try {
            send(this.#stream);
        } catch (error) {
            this.#fail(error);
        }
    }

    #end(stream: LiveStream): void {
        stream.close().catch((error) => this.#fail(error));
    }

    #fail(error: unknown): void {
        this.#error = messageOf(error);
        this.#changed();
    }

    #changed(): void {
        this.#context.onChange({ state: this.#state, error: this.#error });
    }
}
