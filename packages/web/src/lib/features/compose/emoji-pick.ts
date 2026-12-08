/**
 * What picking an emoji puts in a post and in the recent emoji.
 * @module
 */
import type { PickerEmoji } from "./emoji-catalog.ts";
import type { SkinTone } from "./skin-tone.ts";
import { withTone } from "./skin-tone.ts";
import type { EmojiSuggestion } from "./suggestions.ts";

/** `emoji` as it is posted: a Unicode emoji in `tone` if it has one, a custom one as its code. */
export const pickedEmoji = (emoji: PickerEmoji, tone: SkinTone): EmojiSuggestion => {
    const { shortcode, text, url, unicode, toned } = emoji;
    if (url !== undefined) return { kind: "emoji", shortcode, text, url };

    const character = toned === undefined ? unicode ?? text : withTone(toned, tone);

    return { kind: "emoji", shortcode, text: character, unicode: character };
};
