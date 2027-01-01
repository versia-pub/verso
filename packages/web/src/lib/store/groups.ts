/**
 * Notification groups apart from the store: their types and request, their keys, their paging
 * cursors and how a live notification changes one.
 * @module
 */
import type {
    Client,
    GroupedNotificationsResults,
    Notification,
    NotificationGroup,
    NotificationType,
    PageQuery,
    Status,
} from "../api/mod.ts";
import type { Cursors } from "./feed.ts";

/** The types that are grouped, which the account asks the server for and groups live ones by. */
export const GROUPED_TYPES: readonly NotificationType[] = [
    "favourite",
    "follow",
    "reblog",
    "reaction",
];

/** The types whose row shows the whole status, and with it the post it replies to. */
export const WHOLE_STATUS_TYPES: readonly NotificationType[] = ["mention", "quote", "status"];

/** Gets a page of the notification groups, grouped by `GROUPED_TYPES`. */
export const loadGroups = async (
    client: Pick<Client, "groupedNotifications">,
    query: PageQuery & { readonly types?: readonly NotificationType[] },
): Promise<GroupedNotificationsResults> =>
    (await client.groupedNotifications.list({
        ...query,
        grouped_types: GROUPED_TYPES,
        expand_accounts: "partial_avatars",
    })).body;

/** The statuses of `results` that a row shows as a whole post. */
export const wholeStatusesOf = (results: GroupedNotificationsResults): Status[] => {
    const whole = new Set(
        results.notification_groups
            .filter((group) => WHOLE_STATUS_TYPES.includes(group.type))
            .map((group) => group.status_id),
    );

    return results.statuses.filter((status) => whole.has(status.id));
};

/** The most accounts the server samples for a group. */
export const SAMPLE_SIZE = 8;

/** The key of the group of `notification`, when only the types `grouped` are grouped. */
export const groupKeyOf = (
    notification: Notification,
    grouped: readonly NotificationType[],
): string =>
    grouped.includes(notification.type) ? notification.group_key : `ungrouped-${notification.id}`;

/** The paging cursors of the groups that `find` gives. */
export const groupCursors = (
    find: (key: string) => NotificationGroup | undefined,
): Cursors => {
    const get = (key: string): NotificationGroup => {
        const group = find(key);
        if (group === undefined) throw new Error(`The store has no group ${key}`);

        return group;
    };

    return {
        older: (key) => get(key).page_min_id ?? get(key).most_recent_notification_id,
        newer: (key) => get(key).page_max_id ?? get(key).most_recent_notification_id,
    };
};

/** A reaction's emoji, as a group has it. */
type ReactionEmoji = NonNullable<NotificationGroup["emojis"]>[number];

const emojiOf = ({ type, emoji, emoji_url }: Notification): ReactionEmoji[] =>
    type === "reaction" && emoji !== undefined ? [{ emoji, emoji_url: emoji_url ?? null }] : [];

/**
 * The group `key` after `notification` joined it, or `undefined` if it is already in the group:
 * ids are time-ordered, so one not newer than the group's newest is one it has.
 * A group that isn't loaded yet starts at count 1, until its page loads.
 */
export const joinGroup = (
    group: NotificationGroup | undefined,
    notification: Notification,
    key: string,
): NotificationGroup | undefined => {
    const { id, account, status, report, type } = notification;
    const emojis = emojiOf(notification);

    if (group === undefined) {
        return {
            group_key: key,
            notifications_count: 1,
            type,
            most_recent_notification_id: id,
            page_min_id: id,
            page_max_id: id,
            latest_page_notification_at: notification.created_at,
            sample_account_ids: [account.id],
            ...(status === undefined ? {} : { status_id: status.id }),
            ...(report === undefined ? {} : { report }),
            ...(type === "reaction" ? { emojis } : {}),
        };
    }

    if (id <= group.most_recent_notification_id) return undefined;

    const count = group.notifications_count + 1;
    const size = Math.max(group.sample_account_ids.length, Math.min(SAMPLE_SIZE, count));
    const sample = [account.id, ...group.sample_account_ids.filter((other) => other !== account.id)]
        .slice(0, size);

    return {
        ...group,
        notifications_count: count,
        most_recent_notification_id: id,
        page_max_id: id,
        latest_page_notification_at: notification.created_at,
        sample_account_ids: sample,
        ...(emojis.length === 0 ? {} : {
            emojis: [
                ...emojis,
                ...(group.emojis ?? []).filter((other) => other.emoji !== emojis[0]?.emoji),
            ],
        }),
    };
};
