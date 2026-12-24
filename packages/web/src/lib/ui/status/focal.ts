/**
 * The words around the post a thread page is about: who can see it, and its quotes.
 * @module
 */
import type { Status, Visibility } from "../../api/mod.ts";
import { compactCount } from "./labels.ts";

const visibilities: Record<Visibility, string> = {
    public: "Public",
    unlisted: "Unlisted",
    private: "Followers only",
    direct: "Mentioned people only",
};

/** Who can see a post, in the words the composer uses. */
export const visibilityLabel = (visibility: Visibility): string => visibilities[visibility];

/** One part of the line under a post. */
export type MetaPart = {
    readonly text: string;
    /** When the post was edited, on the part that says it was. */
    readonly editedAt?: string;
};

/** The parts of the line under a post: its full time, who can see it, its quotes and any edit. */
export const metaParts = (
    status: Pick<Status, "created_at" | "visibility" | "edited_at" | "quotes_count">,
    fullTime: (iso: string) => string,
    locale?: string,
): MetaPart[] => {
    const parts: MetaPart[] = [
        { text: fullTime(status.created_at) },
        { text: visibilityLabel(status.visibility) },
    ];
    const quotes = status.quotes_count;

    if (quotes > 0) {
        parts.push({
            text: `${compactCount(quotes, locale)} ${quotes === 1 ? "quote" : "quotes"}`,
        });
    }

    if (status.edited_at !== null) parts.push({ text: "Edited", editedAt: status.edited_at });

    return parts;
};
