/**
 * What picking an emoji puts in a post and in the recent emoji.
 * @module
 */
import type { Emoji } from "./emoji-catalog.ts";
import { emojiChar } from "./picker-view.ts";
import type { SkinTone } from "./skin-tone.ts";

/** `emoji` as it is posted: a Unicode emoji in `tone` if it has one, a custom one as its code. */
export const pickedEmoji = (emoji: Emoji, tone: SkinTone): Emoji => {
    const { shortcode, label, url } = emoji;

    return url === undefined
        ? { shortcode, label, text: emojiChar(emoji, tone) }
        : { shortcode, label, text: emoji.text, url };
};
