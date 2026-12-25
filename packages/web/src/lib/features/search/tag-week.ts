/**
 * How much tags were used in the past week, for their counts and graphs.
 * @module
 */
import type { Tag } from "../../api/mod.ts";
import { counted } from "../../ui/status/labels.ts";

const DAYS = 7;

const count = (uses: string | undefined): number => {
    const number = Number(uses);

    return Number.isFinite(number) ? number : 0;
};

/** How many times `tag` was used in the days of its history. */
export const usesOf = (tag: Pick<Tag, "history">): number =>
    tag.history.reduce((sum, day) => sum + count(day.uses), 0);

/** How much `tag` was used in the days of its history, in words. */
export const usesText = (tag: Pick<Tag, "history">): string => {
    const uses = usesOf(tag);
    if (uses === 0) return "No posts in the past 7 days";

    return `${counted(uses, "post")} in the past 7 days`;
};

/** The uses of `tag` on each of the past seven days, oldest first. */
export const weekOf = (tag: Pick<Tag, "history">): readonly number[] =>
    Array.from({ length: DAYS }, (_, day) => count(tag.history[DAYS - 1 - day]?.uses));

/** The most any of `tags` was used on one day, at least 1, for one scale for all their graphs. */
export const peakOf = (tags: readonly Pick<Tag, "history">[]): number =>
    Math.max(1, ...tags.flatMap(weekOf));
