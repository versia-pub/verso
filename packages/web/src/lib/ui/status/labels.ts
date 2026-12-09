/**
 * The words around a status: names of its actions, its reply line and its reactions.
 * @module
 */
import type { StatusMention, StatusReaction } from "../../api/mod.ts";
import type { StatusAction } from "../../store/actions.ts";
import { handleOf } from "./handle.ts";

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

/** The name of an action with its count, like `Boost, 9 boosts`, or just `action` for none. */
export const actionLabel = (
    action: string,
    value: number,
    one: string,
    other: string,
    locale?: string,
): string =>
    value === 0 ? action : `${action}, ${compactCount(value, locale)} ${value === 1 ? one : other}`;

/** Who a status replies to, taken from the accounts it mentions, or that its parent is gone. */
export const replyLine = (
    mentions: readonly Pick<StatusMention, "id" | "acct">[],
    accountId: string | null,
    domain: string,
    parentGone = false,
): string => {
    if (parentGone) return "Replying to a post that's no longer available";

    const acct = mentions.find(({ id }) => id === accountId)?.acct;

    return acct === undefined ? "Replying to a post" : `Replying to ${handleOf(acct, domain)}`;
};

/** What the pill of posts that arrived says. */
export const newPostsLabel = (count: number): string =>
    `${count} new ${count === 1 ? "post" : "posts"}`;

/** A reaction with its count, like `:blob: 6` for a custom emoji or `🎉 14`. */
export const reactionLabel = (reaction: Pick<StatusReaction, "name" | "count" | "url">): string =>
    `${reaction.url === undefined ? reaction.name : `:${reaction.name}:`} ${reaction.count}`;

const actionErrors: Record<StatusAction, readonly [make: string, undo: string]> = {
    favourite: ["favourite this post", "remove your favourite"],
    boost: ["boost this post", "undo your boost"],
    bookmark: ["bookmark this post", "remove your bookmark"],
};

/** What to say when `action` failed, turning it on, or off if `on` is the state it was in. */
export const actionError = (action: StatusAction, on: boolean): string =>
    `Couldn't ${actionErrors[action][on ? 1 : 0]}. Try again.`;
