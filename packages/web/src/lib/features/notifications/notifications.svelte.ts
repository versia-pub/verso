/**
 * The notification state of an account: what is unread, the follow requests and the mentions.
 * @module
 */
import type {
    Client,
    GroupedNotificationsResults,
    Notification,
    NotificationGroup,
    NotificationType,
    PageQuery,
} from "../../api/mod.ts";
import type { Live } from "../../live/live.svelte.ts";
import type { Feed } from "../../store/feed.ts";
import { GROUPED_TYPES, groupKeyOf, loadGroups } from "../../store/groups.ts";
import type { FeedState, StoreState } from "../../store/state.svelte.ts";
import type { Store } from "../../store/store.ts";
import { FollowList } from "../profile/follow-list.svelte.ts";
import { FollowRequests } from "./requests.svelte.ts";
import { Unread } from "./unread.svelte.ts";

const MENTIONS = "notifications:mentions";

/** The types the mentions tab lists. */
const MENTION_TYPES: readonly NotificationType[] = ["mention", "quote"];

/** The unread count, follow requests and mentions of an account. */
export class NotificationsState {
    /** Every notification group, newest first. */
    readonly all: FeedState;
    /** The groups of mentions and quotes. */
    readonly mentions: FeedState;
    /** The marker and the count of unread groups. */
    readonly unread: Unread;
    readonly requests: FollowRequests;
    /** The id up to which "Mark all as read" was pressed, which lists take as read at once. */
    cleared = $state.raw<string | undefined>(undefined);

    #marking: Promise<void> | undefined;
    readonly #mentionsFeed: Feed;
    readonly #client: Client;
    readonly #store: Store;

    /** `feed` holds every notification group; `requestCount` is how many follow requests there are. */
    constructor(client: Client, store: StoreState, feed: Feed, requestCount: number) {
        const load = (query: PageQuery): Promise<GroupedNotificationsResults> =>
            loadGroups(client, { ...query, types: MENTION_TYPES });

        this.#client = client;
        this.#store = store.store;
        this.#mentionsFeed = store.store.groupFeed(MENTIONS, load);
        this.all = store.view("notifications", feed);
        this.mentions = store.groupFeed(MENTIONS, load);
        this.unread = new Unread({
            markers: client.markers,
            unreadCount: (query) => client.groupedNotifications.unreadCount(query),
        });
        this.requests = new FollowRequests({
            list: (query) => client.followRequests.list(query),
            authorize: (id) => client.followRequests.authorize(id),
            reject: (id) => client.followRequests.reject(id),
            store: store.store,
            feed,
            count: requestCount,
        });
    }

    /** A list of everyone in `group`, with the viewer's relationships with new followers. */
    peopleOf({ group_key, type }: Pick<NotificationGroup, "group_key" | "type">): FollowList {
        const { accounts, groupedNotifications } = this.#client;

        return new FollowList({
            list: (query) => groupedNotifications.accounts(group_key, query),
            relationships: type === "follow" ? (ids) => accounts.relationships(ids) : undefined,
            store: this.#store,
        });
    }

    /** Takes in a newer count of follow requests. */
    recountRequests(count: number): void {
        this.requests.count = count;
    }

    /** Gets the marker and the unread count. */
    start(): Promise<void> {
        return this.unread.load();
    }

    /** Gets the unread count again. A failure lands in `unread.error`. */
    refreshUnread(): void {
        void this.unread.refresh();
    }

    /** Marks every notification read, and rejects if it can't. A call while one runs joins it. */
    markAllRead(): Promise<void> {
        this.#marking ??= this.#markAllRead().finally(() => (this.#marking = undefined));

        return this.#marking;
    }

    async #markAllRead(): Promise<void> {
        const newest = await this.#newestId();
        if (newest === undefined) return;

        const before = this.cleared;
        this.cleared = newest;

        const failure = await this.unread.markRead(newest);
        if (failure !== undefined) {
            this.cleared = before;
            throw failure.error;
        }
    }

    /** The id of the newest notification, which is asked for if All may be out of date. */
    async #newestId(): Promise<string | undefined> {
        const { all, mentions } = this;
        const ids = [all.ids, all.incoming, mentions.ids, mentions.incoming]
            .flat()
            .map((key) => this.#store.group(key)?.most_recent_notification_id);

        if (!all.loaded || all.stale || all.cached) {
            const page = await loadGroups(this.#client, { limit: 1 });
            ids.push(page.notification_groups[0]?.most_recent_notification_id);
        }

        return ids.filter((id) => id !== undefined).sort().at(-1);
    }

    /**
     * Has `live` catch the mentions up when it connects. Returns the function that stops it. The
     * mentions are pushed to the feed by `notified`, so the stream doesn't add to it.
     */
    keepUpToDate(live: Live): () => void {
        return live.subscribe({ stream: "user" }, { pushed: this.#mentionsFeed });
    }

    /** Takes in a live notification, which the store already has. */
    notified(notification: Notification): void {
        this.refreshUnread();
        this.requests.notified(notification);

        if (MENTION_TYPES.includes(notification.type)) {
            this.#mentionsFeed.push(groupKeyOf(notification, GROUPED_TYPES));
        }
    }
}
