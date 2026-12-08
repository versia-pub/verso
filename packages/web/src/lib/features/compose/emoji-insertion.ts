/**
 * The spaces an emoji needs where it is inserted, so the server finds a custom one's code.
 * @module
 */

// The server finds a code only when no letter, number or colon touches it (app/kernel/markup.ts).
const endsGlued = /[\p{L}\p{N}:]$/u;
const startsGlued = /^[\p{L}\p{N}:]/u;

/**
 * What to insert between `before` and `after`: `text`, with spaces around a custom emoji's code
 * that would otherwise touch a word.
 */
export const emojiInsertion = (
    before: string,
    after: string,
    text: string,
    custom: boolean,
): string => {
    if (!custom) return text;

    return `${endsGlued.test(before) ? " " : ""}${text}${startsGlued.test(after) ? " " : ""}`;
};
