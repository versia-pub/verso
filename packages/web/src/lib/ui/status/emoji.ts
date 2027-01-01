/**
 * Custom emojis in text: as HTML for a status's content, and as parts for plain text.
 * @module
 */
import type { CustomEmoji } from "../../api/mod.ts";
import { TAG_PATTERN } from "./plain-text.ts";

const SHORTCODE = "[a-zA-Z0-9_]{2,}";
// A reaction names a remote emoji `:name@domain:`.
const DOMAIN = "@[a-zA-Z0-9.-]+(?::[0-9]+)?";

const escape = (text: string): string =>
    text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;").replaceAll("'", "&#39;");

// The group keeps the tags in a `split`.
const TAG = new RegExp(`(${TAG_PATTERN})`);

const byShortcode = (emojis: readonly CustomEmoji[]): Map<string, CustomEmoji> =>
    new Map(emojis.map((emoji) => [emoji.shortcode, emoji]));

/** `html` with each `:shortcode:` of `emojis` in its text, not in its tags, as the emoji's picture. */
export const emojifyHtml = (html: string, emojis: readonly CustomEmoji[]): string => {
    if (emojis.length === 0) return html;

    const known = byShortcode(emojis);
    const pattern = new RegExp(`:(${SHORTCODE}):`, "g");

    return html.split(TAG).map((part, index) =>
        index % 2 === 1 ? part : part.replace(pattern, (code, name: string) => {
            const emoji = known.get(name);
            if (emoji === undefined) return code;

            const src = escape(emoji.static_url);
            const alt = escape(code);
            return `<img class="emoji" src="${src}" alt="${alt}" title="${alt}">`;
        })
    ).join("");
};

/** A piece of plain text: some words, or one emoji. */
export type TextPart =
    | { readonly type: "text"; readonly text: string }
    | { readonly type: "emoji"; readonly emoji: CustomEmoji };

/** `text` cut into words and the emojis of `emojis` that its `:shortcode:`s name. */
export const emojiParts = (text: string, emojis: readonly CustomEmoji[]): TextPart[] => {
    const known = byShortcode(emojis);
    const parts: TextPart[] = [];

    // Splitting on a group gives words at even indexes and shortcodes at odd ones.
    text.split(new RegExp(`:(${SHORTCODE}(?:${DOMAIN})?):`)).forEach((piece, index) => {
        const emoji = index % 2 === 1 ? known.get(piece) : undefined;

        if (emoji !== undefined) parts.push({ type: "emoji", emoji });
        else {
            const words = index % 2 === 1 ? `:${piece}:` : piece;
            if (words !== "") parts.push({ type: "text", text: words });
        }
    });

    return parts;
};
