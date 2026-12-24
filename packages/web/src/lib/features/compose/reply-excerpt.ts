/**
 * What the composer says of the post being replied to or quoted.
 * @module
 */
import type { Status } from "../../api/mod.ts";
import { attachmentLabel } from "../../ui/status/labels.ts";
import { plainText } from "../../ui/status/plain-text.ts";

/** The parts of a status its excerpt reads. */
export type ExcerptSource = Pick<Status, "content" | "spoiler_text" | "media_attachments">;

/** The post's content warning if it has one, else its text, else a name for its media. */
export const replyExcerpt = (status: ExcerptSource): { warning?: string; text: string } => {
    const warning = plainText(status.spoiler_text);
    if (warning !== "") return { warning, text: "" };

    const text = plainText(status.content);
    if (text !== "") return { text };

    return { text: attachmentLabel(status.media_attachments) ?? "" };
};
