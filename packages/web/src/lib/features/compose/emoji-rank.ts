/**
 * How well an emoji's shortcode fits what was typed, for the suggestions and the picker's search.
 * @module
 */

/** An emoji that fits the query, by the shortcode that does. */
export type Ranked = { rank: number; custom: boolean; shortcode: string };

/** How well `shortcode` fits `query`, lower being better, or undefined if it doesn't. */
export const rank = (shortcode: string, query: string): number | undefined => {
    const lower = shortcode.toLowerCase();
    if (lower.startsWith(query)) return 0;
    if (lower.split("_").some((word) => word.startsWith(query))) return 1;

    return lower.includes(query) ? 2 : undefined;
};

/** Orders by rank, then custom before Unicode, then by shortcode, the shorter first, then A-Z. */
export const compare = (a: Ranked, b: Ranked): number =>
    a.rank - b.rank || Number(b.custom) - Number(a.custom) ||
    a.shortcode.length - b.shortcode.length || a.shortcode.localeCompare(b.shortcode);
