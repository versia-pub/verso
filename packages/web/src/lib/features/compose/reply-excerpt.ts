/**
 * What the composer shows of the post being replied to.
 * @module
 */
import type { Status } from "../../api/mod.ts";
import { capitalised, mediaNoun } from "./media-labels.ts";
import { plainText } from "./plain-text.ts";

/** The parts of a status its excerpt reads. */
export type ExcerptSource = Pick<Status, "content" | "spoiler_text" | "media_attachments">;

/** The post's content warning if it has one, else its text, else a name for its media. */
export const replyExcerpt = (status: ExcerptSource): { warning?: string; text: string } => {
    const warning = plainText(status.spoiler_text);
    if (warning !== "") return { warning, text: "" };

    const text = plainText(status.content);
    if (text !== "") return { text };

    const media = status.media_attachments;
    if (media.length === 0) return { text: "" };
    if (media.length === 1) return { text: capitalised(mediaNoun(media[0].type)) };

    return { text: `${media.length} attachments` };
};
