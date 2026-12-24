/**
 * What a reply starts with: the mentions of the people in the conversation, and a visibility no
 * wider than the post it answers.
 * @module
 */
import type { Status, Visibility } from "../../api/mod.ts";

/** From widest to most private. */
const order: readonly Visibility[] = ["public", "unlisted", "private", "direct"];

/** The more private of `a` and `b`. */
export const morePrivate = (a: Visibility, b: Visibility): Visibility =>
    order.indexOf(a) >= order.indexOf(b) ? a : b;

/** The text and visibility a draft starts with. */
export type Prefill = {
    readonly text: string;
    readonly visibility: Visibility;
};

/**
 * Starts a draft of a reply to `target`: a mention of its author and of the others it mentions,
 * except the viewer, and the more private of its visibility and `preferred`. With no target, it
 * is empty and has `preferred`.
 */
export const replyPrefill = (
    target: Status | undefined,
    viewerId: string,
    preferred: Visibility,
): Prefill => {
    if (target === undefined) return { text: "", visibility: preferred };

    const people = [target.account, ...target.mentions].filter(({ id }) => id !== viewerId);
    const handles = [...new Set(people.map(({ acct }) => `@${acct}`))];

    return {
        text: handles.map((handle) => `${handle} `).join(""),
        visibility: morePrivate(target.visibility, preferred),
    };
};
