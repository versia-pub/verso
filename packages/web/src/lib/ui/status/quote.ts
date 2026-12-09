/**
 * What a quote card shows of the status it quotes.
 * @module
 */
import type { MediaAttachment, Quote, ShallowQuote, Status } from "../../api/mod.ts";
import { mediaHidden } from "./media.ts";

/** The most thumbnails a quote card shows. */
const MAX_THUMBS = 4;

/** The quoted status, or null when there is no quote or the status isn't loaded. */
export const quotedStatus = (quote: Quote | ShallowQuote | null | undefined): Status | null =>
    quote !== null && quote !== undefined && "quoted_status" in quote ? quote.quoted_status : null;

/** The media a quote card shows: none, a label in place of it, or thumbnails. */
export type QuoteMedia =
    | { kind: "none" }
    | { kind: "hidden" }
    | { kind: "thumbs"; items: MediaAttachment[] };

/** How a quote card shows the media of `status`. A content warning covers all of it. */
export const quoteMedia = (status: Status): QuoteMedia => {
    if (status.spoiler_text !== "") return { kind: "none" };

    const items = status.media_attachments
        .filter((item) => item.preview_url !== null)
        .slice(0, MAX_THUMBS);
    if (items.length === 0) return { kind: "none" };
    if (mediaHidden(status.sensitive, status.spoiler_text)) return { kind: "hidden" };

    return { kind: "thumbs", items };
};
