/**
 * Counting and limiting a media description by characters, the way the server does, rather than
 * by the UTF-16 units that `String.length` and `maxlength` count.
 * @module
 */

/** How many characters `text` has. */
export const characterCount = (text: string): number => [...text].length;

/** `text` cut to at most `limit` characters. */
export const clippedTo = (text: string, limit: number): string =>
    characterCount(text) <= limit ? text : [...text].slice(0, limit).join("");

/** The hint under the field for a description of `count` characters, of at most `limit`. */
export const descriptionHint = (count: number, limit?: number, locale?: string): string =>
    limit !== undefined && count >= limit
        ? `You've reached the ${limit.toLocaleString(locale)} character limit.`
        : "A sentence or two is enough.";
