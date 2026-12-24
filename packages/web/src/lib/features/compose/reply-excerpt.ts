/**
 * What stands for a post in words: a short excerpt, or a sentence for screen readers.
 * @module
 */
import type { Status } from "../../api/mod.ts";
import { attachmentLabel, extraLabel } from "../../ui/status/labels.ts";
import { nameOf } from "../../ui/status/name.ts";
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

/**
 * What a shown post says to a screen reader, like "Quoting Ada: Look at this (Image)".
 * A `handle` follows the name, in place of the colon.
 */
export const postSentence = (
    opening: string,
    status: ExcerptSource & Pick<Status, "account" | "poll">,
    handle?: string,
): string => {
    const warning = plainText(status.spoiler_text);
    const text = plainText(status.content);
    const extra = extraLabel(status) ?? "";
    const post = text !== "" && extra !== "" ? `${text} (${extra})` : text || extra;
    const said = warning === "" ? post : `Content warning: ${warning}`;
    const who = `${opening} ${nameOf(status.account)}`;

    return [handle === undefined && said !== "" ? `${who}:` : who, handle, said]
        .filter(Boolean)
        .join(" ");
};
