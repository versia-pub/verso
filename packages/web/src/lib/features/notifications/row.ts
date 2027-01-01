/**
 * How a notification group is drawn as a row: its kind, accounts and labels.
 * @module
 */
import type { NotificationGroup, NotificationType } from "../../api/mod.ts";
import { SAMPLE_SIZE, WHOLE_STATUS_TYPES } from "../../store/groups.ts";
import type { Person } from "../../ui/person.ts";
import { counted } from "../../ui/status/labels.ts";

/** How a row is laid out: a status with a line above, a follow request, or words. */
export type RowKind = "status" | "request" | "summary";

/** How many avatars the stack shows. */
const STACK = 3;

/** How many people an opened group shows at first. */
export const FIRST_PEOPLE = 4;

/** What `type`'s row looks like. */
export const rowKind = (type: NotificationType): RowKind => {
    // The store loads the replied-to posts of the same list of types.
    if (WHOLE_STATUS_TYPES.includes(type)) return "status";

    return type === "follow_request" ? "request" : "summary";
};

/** `listed` followed by those of `more` it doesn't have, each account once. */
export const mergePeople = (
    listed: readonly Person[],
    more: readonly Person[],
): readonly Person[] => {
    const seen = new Set<string>();

    return [...listed, ...more].filter(({ id }) => !seen.has(id) && seen.add(id));
};

/** The accounts whose avatars the stack shows. */
export const stackOf = <T>(accounts: readonly T[]): readonly T[] => accounts.slice(0, STACK);

/** How many of `others` accounts the stack of `shown` faces leaves out. */
export const hiddenCount = (others: number, shown: number): number => Math.max(0, others - shown);

/** How many accounts caused `group`. Its count is of notifications, several of which one can cause. */
export const accountCount = (
    group: Pick<NotificationGroup, "notifications_count" | "sample_account_ids">,
): number => {
    const sampled = group.sample_account_ids.length;

    return sampled < SAMPLE_SIZE ? sampled : Math.max(group.notifications_count, sampled);
};

/** The label of the button that shows all `count` accounts of a group. */
export const expandLabel = (count: number): string => `Show all ${count} accounts`;

/** What the pill of notifications that arrived says. */
export const newNotificationsLabel = (count: number): string => counted(count, "new notification");

/** "1 other" or "5 others". */
export const othersLabel = (count: number): string => counted(count, "other");

/**
 * How many people of a group aren't shown. `count` is only trusted until all are listed, as one
 * account can cause several notifications.
 */
export const peopleLeft = (
    count: number,
    listed: number,
    shown: number,
    done: boolean,
): number => (done ? listed : Math.max(count, listed)) - shown;

/** The id of the newest notification among the groups at the top of the list, if any has loaded. */
export const newestShownId = (
    keys: readonly string[],
    group: (key: string) => Pick<NotificationGroup, "most_recent_notification_id"> | undefined,
): string | undefined =>
    keys.length === 0 ? undefined : group(keys[0])?.most_recent_notification_id;
