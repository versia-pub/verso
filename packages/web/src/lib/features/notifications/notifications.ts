/**
 * The notification state of an account: what is unread, the follow requests and the mentions.
 * @module
 */
import type { Notification, NotificationType } from "../../api/mod.ts";
import type { Feed } from "../../store/feed.ts";
import { GROUPED_TYPES, groupKeyOf } from "../../store/groups.ts";
import type { Store } from "../../store/store.ts";
import { FollowRequests, type RequestsContext } from "./requests.ts";
import { Unread, type UnreadContext } from "./unread.ts";

/** The types the mentions tab lists. */
export const MENTION_TYPES: readonly NotificationType[] = ["mention", "quote"];

/** What `Notifications` works with, which a `Client`'s methods fit. */
export type NotificationsContext = Pick<UnreadContext, "markers" | "unreadCount" | "onChange"> & {
    readonly followRequests: Pick<RequestsContext, "list" | "authorize" | "reject" | "hold">;
    readonly store: Store;
    /** The feed of all notification groups. */
    readonly feed?: Feed;
    /** The feed of the groups of mentions. */
    readonly mentions: Feed;
    /** How many follow requests there are at the start. */
    readonly requestCount: number;
};

/** The unread count, follow requests and mentions of an account. Every change calls `onChange`. */
export class Notifications {
    readonly unread: Unread;
    readonly requests: FollowRequests;
    readonly #mentions: Feed;

    constructor(context: NotificationsContext) {
        this.#mentions = context.mentions;
        this.unread = new Unread(context);
        this.requests = new FollowRequests({
            ...context.followRequests,
            store: context.store,
            feed: context.feed,
            count: context.requestCount,
            onChange: context.onChange,
        });
    }

    /** Gets the marker and the unread count. */
    start(): Promise<void> {
        return this.unread.load();
    }

    /** Gets the unread count again, which a reconnect may have left behind. */
    refreshUnread(): Promise<void> {
        return this.unread.refresh();
    }

    /** Takes in a live notification, which the store already has. */
    notified(notification: Notification): void {
        // A failed refresh lands in `unread.error`.
        void this.unread.refresh();
        this.requests.notified(notification);

        if (MENTION_TYPES.includes(notification.type)) {
            this.#mentions.push(groupKeyOf(notification, GROUPED_TYPES));
        }
    }
}
