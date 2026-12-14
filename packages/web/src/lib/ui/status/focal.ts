/**
 * The words around the post a thread page is about: who can see it, and its counts.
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

/** The parts of the line under a post: its full time, who can see it, and whether it was edited. */
export const metaParts = (
    status: Pick<Status, "created_at" | "visibility" | "edited_at">,
    fullTime: (iso: string) => string,
): string[] => {
    const parts = [fullTime(status.created_at), visibilityLabel(status.visibility)];

    if (status.edited_at !== null) parts.push("Edited");

    return parts;
};

/** One count under a post, like 12 boosts. */
export type Stat = { count: string; label: string };

type Counted = readonly [value: number, one: string, other: string];

/** The counts under a post. A count of nothing is left out. */
export const stats = (
    status: Pick<Status, "replies_count" | "reblogs_count" | "favourites_count" | "quotes_count">,
    locale?: string,
): Stat[] => {
    const counted: Counted[] = [
        [status.replies_count, "reply", "replies"],
        [status.reblogs_count, "boost", "boosts"],
        [status.favourites_count, "like", "likes"],
        [status.quotes_count ?? 0, "quote", "quotes"],
    ];

    return counted
        .filter(([value]) => value > 0)
        .map(([value, one, other]) => ({
            count: compactCount(value, locale),
            label: value === 1 ? one : other,
        }));
};
