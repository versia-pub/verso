/**
 * How a notification group is drawn as a row: its kind, icon, sentence, accounts and excerpt.
 * @module
 */
import type {
    Account,
    CustomEmoji,
    NotificationGroup,
    NotificationType,
    PartialAccountWithAvatar,
    Status,
} from "../../api/mod.ts";
import { attachmentLabel } from "../../ui/status/labels.ts";
import { nameOf } from "../../ui/status/name.ts";
import { replyExcerpt } from "../compose/reply-excerpt.ts";
import type { Summary } from "./summary.ts";

/** How a row is laid out: a status with a line above, a follow request, or a sentence. */
export type RowKind = "status" | "request" | "summary";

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

/** How many avatars the stack shows. */
const STACK = 4;

/** How many characters of a status the excerpt shows. */
const EXCERPT = 90;

/** What `type`'s row looks like. */
export const rowKind = (type: NotificationType): RowKind => {
    switch (type) {
        case "mention":
        case "quote":
        case "status":
            return "status";
        case "follow_request":
            return "request";
        case "favourite":
        case "reblog":
        case "reaction":
        case "follow":
        case "poll":
        case "update":
        case "quoted_update":
        case "admin.sign_up":
        case "admin.report":
        case "severed_relationships":
        case "moderation_warning":
            return "summary";
    }

    const unhandled: never = type;

    throw new Error(`Unhandled notification type ${unhandled}`);
};

/** The icon of `type`'s row. A mention shows a reply icon when `replied`. */
export const typeIcon = (type: NotificationType, replied = false): IconKey => {
    switch (type) {
        case "favourite":
            return "heart";
        case "reblog":
            return "repeat";
        case "reaction":
            return "smile-plus";
        case "follow":
        case "follow_request":
        case "admin.sign_up":
            return "user-plus";
        case "poll":
            return "chart-bar";
        case "update":
        case "quoted_update":
            return "pencil";
        case "admin.report":
            return "flag";
        case "severed_relationships":
            return "unlink";
        case "moderation_warning":
            return "shield-alert";
        case "mention":
            return replied ? "reply" : "at-sign";
        case "quote":
            return "quote";
        case "status":
            return "bell";
    }

    const unhandled: never = type;

    throw new Error(`Unhandled notification type ${unhandled}`);
};

/** An account as a row names it, known in full or in part. */
export type Person = {
    readonly id: string;
    /** The display name, or the username without one, or the handle of an account known in part. */
    readonly name: string;
    /** The emojis in `name`. */
    readonly emojis: readonly CustomEmoji[];
    readonly acct: string;
    /** The account's page. Not known for an account that isn't in the store. */
    readonly url: string | undefined;
    readonly avatar: string | undefined;
};

/** The account `id`, from the fullest of `full` and `partial` there is. */
export const personOf = (
    id: string,
    full: Account | undefined,
    partial?: PartialAccountWithAvatar,
): Person => {
    if (full !== undefined) {
        return {
            id,
            name: nameOf(full),
            emojis: full.emojis,
            acct: full.acct,
            url: full.url,
            avatar: full.avatar_static,
        };
    }

    return {
        id,
        name: partial?.acct ?? "Someone",
        emojis: [],
        acct: partial?.acct ?? "",
        url: partial?.url,
        avatar: partial?.avatar_static,
    };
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

/** How many accounts caused `group`, which is more than its sample when the sample is cut. */
export const accountCount = (
    group: Pick<NotificationGroup, "notifications_count" | "sample_account_ids">,
): number => Math.max(group.notifications_count, group.sample_account_ids.length);

/** The label of the button that shows all `count` accounts of a group. */
export const expandLabel = (count: number): string => `Show all ${count} accounts`;

/** What the pill of notifications that arrived says. */
export const newNotificationsLabel = (count: number): string =>
    `${count} new ${count === 1 ? "notification" : "notifications"}`;

/** "1 other" or "5 others". */
export const othersLabel = (count: number): string =>
    `${count} ${count === 1 ? "other" : "others"}`;

/** Whether accounts are left to load: before the first page while some are unlisted, then until done. */
export const hasMore = (
    count: number,
    listed: number,
    started: boolean,
    done: boolean,
): boolean => started ? !done : count > listed;

/** A piece of a row's sentence: an account's name, plain text, or how many others there are. */
export type Piece =
    | { readonly type: "actor"; readonly id: string }
    | { readonly type: "text"; readonly text: string }
    | { readonly type: "others"; readonly text: string };

/** The sentence of `summary` in pieces, so each actor is a link of its own. */
export const sentence = ({ actors, others, action }: Summary): readonly Piece[] => {
    if (actors.length === 0) return [{ type: "text", text: action }];

    const pieces: Piece[] = [];

    actors.forEach((id, index) => {
        if (index > 0) pieces.push({ type: "text", text: others === 0 ? " and " : ", " });
        pieces.push({ type: "actor", id });
    });
    if (others > 0) {
        pieces.push({ type: "text", text: " and " }, { type: "others", text: othersLabel(others) });
    }
    pieces.push({ type: "text", text: ` ${action}` });

    return pieces;
};

/** `text` cut to `max` characters, which are never half an emoji, with `…` where it was cut. */
export const clip = (text: string, max: number): string => {
    const characters = Array.from(new Intl.Segmenter().segment(text), ({ segment }) => segment);
    if (characters.length <= max) return text;

    return `${characters.slice(0, max).join("").trimEnd()}…`;
};

/** What the line under a row says of the status: its warning, text or media, in quotes. */
export const excerptLabel = (
    status: Pick<Status, "content" | "spoiler_text" | "media_attachments">,
): string => {
    const { warning, text } = replyExcerpt(status);
    const shown = warning ?? text;

    return shown === "" ? "View post" : `“${clip(shown, EXCERPT)}”`;
};

/** What a status row notes under the text: its media, else "Poll", else nothing. */
export const statusExtra = (
    status: Pick<Status, "media_attachments" | "poll">,
): string | undefined =>
    attachmentLabel(status.media_attachments) ?? (status.poll === null ? undefined : "Poll");

/** The id of the newest notification among the groups at the top of the list, if any has loaded. */
export const newestShownId = (
    keys: readonly string[],
    group: (key: string) => Pick<NotificationGroup, "most_recent_notification_id"> | undefined,
): string | undefined =>
    keys.length === 0 ? undefined : group(keys[0])?.most_recent_notification_id;
