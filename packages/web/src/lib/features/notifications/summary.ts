/**
 * Who a notification group is from, what they did and the icon for it.
 * @module
 */
import type { NotificationGroup, NotificationType, Status } from "../../api/mod.ts";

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

/** What a notification group is about. */
export type Summary = {
    /** The id of the newest account, or undefined if the group names nobody. */
    readonly actor: string | undefined;
    /** What they did, for the line over a post or a group that names nobody, else "". */
    readonly action: string;
    readonly icon: IconKey;
};

type Entry = {
    readonly icon: IconKey;
    readonly action?: string;
    /** Whether the group names no account. */
    readonly impersonal?: boolean;
};

const ENTRIES: Readonly<
    Record<NotificationType, Entry | ((status: Status | undefined, viewerId: string) => Entry)>
> = {
    favourite: { icon: "heart" },
    reblog: { icon: "repeat" },
    reaction: { icon: "smile-plus" },
    follow: { icon: "user-plus" },
    follow_request: { icon: "user-plus" },
    mention: (status, viewerId) =>
        status?.in_reply_to_account_id === viewerId
            ? { icon: "reply", action: "replied" }
            : { icon: "at-sign", action: "mentioned you" },
    quote: { icon: "quote", action: "quoted your post" },
    status: { icon: "bell", action: "posted" },
    update: { icon: "pencil" },
    quoted_update: { icon: "pencil" },
    "admin.sign_up": { icon: "user-plus" },
    "admin.report": { icon: "flag" },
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

/** What `group` is about for the viewer `viewerId`, from `status` if it has one that is known. */
export const summary = (
    group: NotificationGroup,
    status: Status | undefined,
    viewerId: string,
): Summary => {
    const entry = ENTRIES[group.type];
    const { icon, action = "", impersonal } = typeof entry === "function"
        ? entry(status, viewerId)
        : entry;
    const actor = impersonal ? undefined : group.sample_account_ids[0];

    return { actor, action, icon };
};
