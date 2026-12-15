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

/** The parts of the line under a post: its full time, who can see it, its quotes and any edit. */
export const metaParts = (
    status: Pick<Status, "created_at" | "visibility" | "edited_at" | "quotes_count">,
    fullTime: (iso: string) => string,
    locale?: string,
): string[] => {
    const parts = [fullTime(status.created_at), visibilityLabel(status.visibility)];
    const quotes = status.quotes_count ?? 0;

    if (quotes > 0) {
        parts.push(`${compactCount(quotes, locale)} ${quotes === 1 ? "quote" : "quotes"}`);
    }

    if (status.edited_at !== null) parts.push("Edited");

    return parts;
};
