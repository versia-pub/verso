/**
 * The notification state of an account as the UI reads it: reading the unread count, the follow
 * requests or the mentions updates what read them when they change.
 * @module
 */
import { createSubscriber } from "svelte/reactivity";
import type {
    Account,
    Client,
    GroupedNotificationsResults,
    Notification,
    PageQuery,
} from "../../api/mod.ts";
import type { Live } from "../../live/live.svelte.ts";
import type { Page } from "../../load/paged-list.svelte.ts";
import type { Feed } from "../../store/feed.ts";
import { GROUPED_TYPES } from "../../store/groups.ts";
import type { FeedState, StoreState } from "../../store/state.svelte.ts";
import { MENTION_TYPES, Notifications } from "./notifications.ts";
import type { FollowRequests } from "./requests.ts";
import type { Unread } from "./unread.ts";

const MENTIONS = "notifications:mentions";

/**
 * A `Notifications` whose unread count and follow requests are reactive. Read them through
 * `unread` and `requests` each time, so the reader tracks their changes.
 */
export class NotificationsState {
    /** Every notification group, newest first. */
    readonly all: FeedState;
    /** The groups of mentions and quotes. */
    readonly mentions: FeedState;

    readonly #notifications: Notifications;
    readonly #mentionsFeed: Feed;
    readonly #track: () => void;
    readonly #client: Client;

    /** `feed` holds every notification group; `requestCount` is how many follow requests there are. */
    constructor(client: Client, store: StoreState, feed: Feed, requestCount: number) {
        let update: (() => void) | undefined;
        this.#track = createSubscriber((next) => {
            update = next;

            return () => (update = undefined);
        });

        const load = async (query: PageQuery): Promise<GroupedNotificationsResults> =>
            (await client.groupedNotifications.list({
                ...query,
                types: MENTION_TYPES,
                grouped_types: GROUPED_TYPES,
                expand_accounts: "partial_avatars",
            })).body;
        const mentions = store.store.groupFeed(MENTIONS, load);

        this.#client = client;
        this.#mentionsFeed = mentions;
        this.all = store.view("notifications", feed);
        this.mentions = store.groupFeed(MENTIONS, load);
        this.#notifications = new Notifications({
            markers: client.markers,
            unreadCount: (query) => client.groupedNotifications.unreadCount(query),
            followRequests: {
                list: (query) => client.followRequests.list(query),
                authorize: (id) => client.followRequests.authorize(id),
                reject: (id) => client.followRequests.reject(id),
            },
            store: store.store,
            feed,
            mentions,
            requestCount,
            onChange: () => update?.(),
        });
    }

    get unread(): Unread {
        this.#track();

        return this.#notifications.unread;
    }

    get requests(): FollowRequests {
        this.#track();

        return this.#notifications.requests;
    }

    /** Gets the first page of the accounts of a group. */
    loadAccounts(groupKey: string): Promise<Page<Account>> {
        return this.#client.groupedNotifications.accounts(groupKey);
    }

    /** Takes in a newer count of follow requests. */
    recountRequests(count: number): void {
        this.#notifications.requests.recount(count);
    }

    /** Gets the marker and the unread count. */
    start(): Promise<void> {
        return this.#notifications.start();
    }

    /** Gets the unread count again. A failure lands in `unread.error`. */
    refreshUnread(): void {
        void this.#notifications.refreshUnread();
    }

    /**
     * Has `live` catch the mentions up when it connects. Returns the function that stops it. The
     * mentions are pushed to the feed by `notified`, so the stream doesn't add to it.
     */
    keepUpToDate(live: Live): () => void {
        return live.subscribe({ stream: "user" }, { pushed: this.#mentionsFeed });
    }

    /** Takes in a live notification. */
    notified(notification: Notification): void {
        this.#notifications.notified(notification);
    }
}
