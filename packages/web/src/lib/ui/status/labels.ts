/**
 * The words around a status: names of its actions and media, its reply line and its reactions.
 * @module
 */
import type { Status, StatusMention, StatusReaction } from "../../api/mod.ts";
import type { StatusAction } from "../../store/actions.ts";
import type { Task } from "../toasts.ts";
import { plainText } from "./plain-text.ts";

const formats = new Map<string | undefined, Intl.NumberFormat>();

/** `value` shortened like `1.2K`. */
export const compactCount = (value: number, locale?: string): string => {
    let format = formats.get(locale);

    if (format === undefined) {
        format = new Intl.NumberFormat(locale, { notation: "compact" });
        formats.set(locale, format);
    }

    return format.format(value);
};

/** `count` with its noun, like `1 vote` or `4 votes`. */
export const counted = (count: number, one: string, other = `${one}s`): string =>
    `${count} ${count === 1 ? one : other}`;

/** The name of an action with its count, like `Boost, 9 boosts`, or just `action` for none. */
export const actionLabel = (
    action: string,
    value: number,
    one: string,
    other: string,
    locale?: string,
): string =>
    value === 0 ? action : `${action}, ${compactCount(value, locale)} ${value === 1 ? one : other}`;

const nouns: Readonly<Record<string, string>> = {
    image: "image",
    gifv: "GIF",
    video: "video",
    audio: "audio",
};

/** What one media of `type` is called: "image", "GIF", "video", "audio" or "file". */
export const mediaNoun = (type: string): string => nouns[type] ?? "file";

/** `text` with its first letter in upper case. */
export const capitalised = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** What `media` is called: "Image" for one, "3 attachments" for several, or `undefined` for none. */
export const attachmentLabel = (media: Status["media_attachments"]): string | undefined => {
    if (media.length === 0) return undefined;
    if (media.length === 1) return capitalised(mediaNoun(media[0].type));

    return `${media.length} attachments`;
};

/** What a post has besides text: its media, else "Poll", else nothing. */
export const extraLabel = (
    status: Pick<Status, "media_attachments" | "poll">,
): string | undefined =>
    attachmentLabel(status.media_attachments) ?? (status.poll === null ? undefined : "Poll");

/** `extraLabel` for a post with no text or warning, whose content can still have empty tags. */
export const textlessLabel = (
    status: Pick<Status, "content" | "spoiler_text" | "media_attachments" | "poll">,
): string | undefined =>
    plainText(status.content) === "" && status.spoiler_text === "" ? extraLabel(status) : undefined;
/** Who a status replies to, by the handle rows show, or that its parent is gone. */
export const replyLine = (
    mentions: readonly Pick<StatusMention, "id" | "acct">[],
    accountId: string | null,
    parentGone = false,
): string => {
    if (parentGone) return "Replying to a post that’s no longer available";

    const acct = mentions.find(({ id }) => id === accountId)?.acct;

    return acct === undefined ? "Replying to a post" : `Replying to @${acct}`;
};

/** What the pill of posts that arrived says. */
export const newPostsLabel = (count: number): string => counted(count, "new post");

/** A reaction with its count, like `:blob: 6` for a custom emoji or `🎉 14`. */
export const reactionLabel = (reaction: Pick<StatusReaction, "name" | "count" | "url">): string =>
    `${reaction.url === undefined ? reaction.name : `:${reaction.name}:`} ${reaction.count}`;

type Words = Required<Pick<Task, "what" | "many">>;

const actionWords: Record<StatusAction, readonly [make: Words, undo: Words]> = {
    favourite: [
        { what: "like the post", many: (count) => `like ${count} posts` },
        { what: "remove your like", many: (count) => `remove ${count} likes` },
    ],
    boost: [
        { what: "boost the post", many: (count) => `boost ${count} posts` },
        { what: "undo your boost", many: (count) => `undo ${count} boosts` },
    ],
    bookmark: [
        { what: "bookmark the post", many: (count) => `bookmark ${count} posts` },
        { what: "remove your bookmark", many: (count) => `remove ${count} bookmarks` },
    ],
};

/**
 * What failed when `action` on the status `id` did, turning it on, or off if `on` is the state it
 * was in.
 */
export const actionTask = (action: StatusAction, on: boolean, id: string): Task => ({
    ...actionWords[action][on ? 1 : 0],
    id,
});
