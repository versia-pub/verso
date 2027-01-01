/**
 * What a notification group says, as who did it, what they did and the icon for it.
 * @module
 */
import type { NotificationGroup, NotificationType, Status } from "../../api/mod.ts";
import { accountCount } from "./row.ts";

/** The icon a row shows, named like its file in `@lucide/svelte/icons`. */
export type IconKey =
    | "heart"
    | "repeat"
    | "smile-plus"
    | "user-plus"
    | "chart-bar"
    | "pencil"
    | "flag"
    | "unlink"
    | "shield-alert"
    | "at-sign"
    | "reply"
    | "quote"
    | "bell";

/** What a group says. */
export type Summary = {
    /** The ids of the accounts to name, at most two. */
    readonly actors: readonly string[];
    /** How many more accounts than `actors` caused the group. */
    readonly others: number;
    /** What they did, like "liked your post", or the whole sentence if there are no actors. */
    readonly action: string;
    readonly icon: IconKey;
};

type Entry = {
    readonly icon: IconKey;
    readonly action: string;
    /** Whether the sentence names no account. */
    readonly impersonal?: boolean;
};

/** How many accounts a summary names. */
const NAMED = 2;

const ENTRIES: Readonly<
    Record<NotificationType, Entry | ((status: Status | undefined, viewerId: string) => Entry)>
> = {
    favourite: { icon: "heart", action: "liked your post" },
    reblog: { icon: "repeat", action: "boosted your post" },
    reaction: { icon: "smile-plus", action: "reacted to your post" },
    follow: { icon: "user-plus", action: "followed you" },
    follow_request: { icon: "user-plus", action: "asked to follow you" },
    mention: (status, viewerId) =>
        status?.in_reply_to_account_id === viewerId
            ? { icon: "reply", action: "replied" }
            : { icon: "at-sign", action: "mentioned you" },
    quote: { icon: "quote", action: "quoted your post" },
    status: { icon: "bell", action: "posted" },
    update: { icon: "pencil", action: "edited a post" },
    quoted_update: { icon: "pencil", action: "edited a post you quoted" },
    "admin.sign_up": { icon: "user-plus", action: "signed up" },
    "admin.report": { icon: "flag", action: "filed a report" },
    poll: (status, viewerId) => ({
        icon: "chart-bar",
        action: status?.account.id === viewerId
            ? "Your poll has ended"
            : "A poll you voted in has ended",
        impersonal: true,
    }),
    severed_relationships: {
        icon: "unlink",
        action: "You lost some follows or followers",
        impersonal: true,
    },
    moderation_warning: {
        icon: "shield-alert",
        action: "A moderator took action on your account",
        impersonal: true,
    },
};

/** What `group` says to the viewer `viewerId`, about `status` if it has one that is known. */
export const summary = (
    group: NotificationGroup,
    status: Status | undefined,
    viewerId: string,
): Summary => {
    const entry = ENTRIES[group.type];
    const { icon, action, impersonal } = typeof entry === "function"
        ? entry(status, viewerId)
        : entry;
    if (impersonal) return { actors: [], others: 0, action, icon };

    const actors = group.sample_account_ids.slice(0, NAMED);
    const others = Math.max(0, accountCount(group) - actors.length);

    return { actors, others, action, icon };
};
