/**
 * How long a status's text is, as the server counts it, so the composer can show what is left.
 * @module
 */
import { LinkifyIt } from "linkify-it";
import { shortcodePattern } from "../../api/mod.ts";

/** What a link counts as, however long it is. */
const charactersPerLink = 23;

const linkify = new LinkifyIt();

const hashtagPattern = String.raw`[\p{L}\p{M}\p{N}_·‌]*[\p{L}\p{M}_·‌][\p{L}\p{M}\p{N}_·‌]*`;

/** Mentions, hashtags and shortcodes, as the server finds them. */
export const pattern = new RegExp(
    [
        String.raw`(?<![\p{L}\p{N}_/])@(?<username>[a-z0-9_]+(?:[a-z0-9_.-]*[a-z0-9_])?)` +
        String.raw`(?:@(?<domain>[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+))?`,
        String.raw`(?<![\p{L}\p{M}\p{N}_/)])#(?<tag>${hashtagPattern})`,
        String.raw`(?<![\p{L}\p{N}:]):(?<shortcode>${shortcodePattern}):(?![\p{L}\p{N}:])`,
    ].join("|"),
    "giu",
);

/**
 * How long `text` is: by what readers see as one character, with each web address counting as 23
 * and mentions of remote accounts as `@username`.
 */
export const countText = (text: string): number => {
    let counted = "";
    let from = 0;

    for (const link of linkify.match(text) ?? []) {
        if (!/^https?:$/i.test(link.schema)) continue;

        counted += text.slice(from, link.index) + "x".repeat(charactersPerLink);
        from = link.lastIndex;
    }
    counted += text.slice(from);

    const short = counted.replace(
        pattern,
        (match, username?: string) => username ? `@${username}` : match,
    );

    return [...new Intl.Segmenter().segment(short)].length;
};

/** How many characters are left for a status with `text` and a content warning `spoiler`. */
export const remaining = (text: string, spoiler: string, max: number): number =>
    max - countText(text) - countText(spoiler);
