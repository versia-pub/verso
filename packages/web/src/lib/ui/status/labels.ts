/**
 * The words around a status: names of its actions, its reply line and its reactions.
 * @module
 */
import type { StatusMention, StatusReaction } from "../../api/mod.ts";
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

/** Who a status replies to, taken from the accounts it mentions. */
export const replyLine = (
    mentions: readonly Pick<StatusMention, "id" | "acct">[],
    accountId: string,
    domain: string,
): string => {
    const acct = mentions.find(({ id }) => id === accountId)?.acct;

    return acct === undefined ? "Replying to a post" : `Replying to ${handleOf(acct, domain)}`;
};

/** What the pill of posts that arrived says. */
export const newPostsLabel = (count: number): string =>
    `${count} new ${count === 1 ? "post" : "posts"}`;

/** A reaction with its count, like `:blob: 6` for a custom emoji or `🎉 14`. */
export const reactionLabel = (reaction: Pick<StatusReaction, "name" | "count" | "url">): string =>
    `${reaction.url === undefined ? reaction.name : `:${reaction.name}:`} ${reaction.count}`;
