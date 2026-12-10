/**
 * What the list of saved drafts shows.
 * @module
 */
import { isEmpty } from "./autosave.ts";
import type { Draft } from "./drafts.ts";
import { parseMarkdown } from "./editor/markdown.ts";

/** The drafts with something in them, other than `currentId`, in their order. */
export const otherDrafts = (drafts: readonly Draft[], currentId: string): Draft[] =>
    drafts.filter((draft) => draft.id !== currentId && !isEmpty(draft));

/** What `draft` says in a line of at most `max` characters, or else what it holds. */
export const draftExcerpt = (draft: Draft, max = 120): string => {
    // By code point, so an emoji isn't cut in half.
    const chars = [...draftSummary(draft)];

    return chars.length > max ? `${chars.slice(0, max).join("").trimEnd()}…` : chars.join("");
};

/** The text of `draft` on one line, or else its spoiler, attachments or poll. */
const draftSummary = (draft: Draft): string => {
    const doc = parseMarkdown(draft.text);
    const text = doc.textBetween(0, doc.content.size, " ", " ").replace(/\s+/g, " ").trim();

    if (text !== "") return text;
    if (draft.spoiler.trim() !== "") return draft.spoiler.trim();
    if (draft.media.length > 0) {
        return `${draft.media.length} ${draft.media.length === 1 ? "attachment" : "attachments"}`;
    }

    return draft.poll === null ? "" : "Poll";
};

/** Whether `draft` answers a status, quotes one or stands alone. */
export const draftKind = (draft: Draft): "reply" | "quote" | "post" =>
    draft.inReplyToId !== null ? "reply" : draft.quotedStatusId !== null ? "quote" : "post";
