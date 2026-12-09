/**
 * What a notification group says, as who did it and what they did.
 * @module
 */
import type { NotificationGroup, NotificationType, Status } from "../../api/mod.ts";

/** What a group says. */
export type Summary = {
    /** The ids of the accounts to name, at most two. */
    readonly actors: readonly string[];
    /** How many more accounts than `actors` caused the group. */
    readonly others: number;
    /** What they did, like "liked your post", or the whole sentence if there are no actors. */
    readonly action: string;
};

/** How many accounts a summary names. */
const NAMED = 2;

/** The types whose sentence has no account in it. */
const NO_ACTORS = new Set<NotificationType>([
    "poll",
    "severed_relationships",
    "moderation_warning",
]);

/** Whether `status` replies to the viewer `viewerId`. */
export const repliesToViewer = (status: Status | undefined, viewerId: string): boolean =>
    status?.in_reply_to_account_id === viewerId;

const actionOf = (
    type: NotificationType,
    status: Status | undefined,
    viewerId: string,
): string => {
    switch (type) {
        case "favourite":
            return "liked your post";
        case "reblog":
            return "boosted your post";
        case "reaction":
            return "reacted to your post";
        case "follow":
            return "followed you";
        case "follow_request":
            return "asked to follow you";
        case "mention":
            return repliesToViewer(status, viewerId) ? "replied" : "mentioned you";
        case "quote":
            return "quoted your post";
        case "status":
            return "posted";
        case "update":
            return "edited a post";
        case "quoted_update":
            return "edited a post you quoted";
        case "admin.sign_up":
            return "signed up";
        case "admin.report":
            return "filed a report";
        case "poll":
            return status?.account.id === viewerId
                ? "Your poll has ended"
                : "A poll you voted in has ended";
        case "severed_relationships":
            return "You lost some follows or followers";
        case "moderation_warning":
            return "A moderator took action on your account";
    }

    const unhandled: never = type;

    throw new Error(`Unhandled notification type ${unhandled}`);
};

/** What `group` says to the viewer `viewerId`, about `status` if it has one that is known. */
export const summary = (
    group: NotificationGroup,
    status: Status | undefined,
    viewerId: string,
): Summary => {
    const action = actionOf(group.type, status, viewerId);
    if (NO_ACTORS.has(group.type)) return { actors: [], others: 0, action };

    const actors = group.sample_account_ids.slice(0, NAMED);

    return { actors, others: Math.max(0, group.notifications_count - actors.length), action };
};

/** The summary as plain text, with the names of its actors given by `nameOf`. */
export const summaryText = (
    { actors, others, action }: Summary,
    nameOf: (id: string) => string,
): string => {
    if (actors.length === 0) return action;

    const names = actors.map(nameOf);
    if (others === 0) return `${names.join(" and ")} ${action}`;

    return `${names.join(", ")} and ${others} ${others === 1 ? "other" : "others"} ${action}`;
};
