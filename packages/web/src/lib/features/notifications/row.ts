/**
 * How a notification group is drawn as a row: its kind, sentence, accounts and excerpt.
 * @module
 */
import type { NotificationGroup, NotificationType, Status } from "../../api/mod.ts";
import { SAMPLE_SIZE, WHOLE_STATUS_TYPES } from "../../store/groups.ts";
import type { Person } from "../../ui/person.ts";
import { counted } from "../../ui/status/labels.ts";
import { clip, quoted } from "../../ui/status/plain-text.ts";
import { replyExcerpt } from "../compose/reply-excerpt.ts";
import type { Summary } from "./summary.ts";

/** How a row is laid out: a status with a line above, a follow request, or a sentence. */
export type RowKind = "status" | "request" | "summary";

/** How many avatars the stack shows. */
const STACK = 4;

/** How many characters of a status the excerpt shows. */
const EXCERPT = 90;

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
export const sentence = (
    { actors, others, action }: Omit<Summary, "icon">,
): readonly Piece[] => {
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

/** What the line under a row says of the status: its warning, text or media, in quotes. */
export const excerptLabel = (
    status: Pick<Status, "content" | "spoiler_text" | "media_attachments">,
): string => {
    const { warning, text } = replyExcerpt(status);
    const shown = warning ?? text;

    return shown === "" ? "View post" : quoted(clip(shown, EXCERPT));
};

/** The id of the newest notification among the groups at the top of the list, if any has loaded. */
export const newestShownId = (
    keys: readonly string[],
    group: (key: string) => Pick<NotificationGroup, "most_recent_notification_id"> | undefined,
): string | undefined =>
    keys.length === 0 ? undefined : group(keys[0])?.most_recent_notification_id;
