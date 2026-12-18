/**
 * What the emoji picker shows: the recent emoji as a section, and an emoji or a skin tone as text.
 * @module
 */
import type { Emoji, EmojiSection } from "./emoji-catalog.ts";
import { type SkinTone, withTone } from "./skin-tone.ts";

/** The id of the section of recent emoji. */
export const recentId = "recent";

/** `sections`, with the `recent` emoji first as their own section if there are any. */
export const withRecentSection = (
    sections: readonly EmojiSection[],
    recent: readonly Emoji[],
): EmojiSection[] =>
    recent.length === 0
        ? [...sections]
        : [{ id: recentId, label: "Recently used", emoji: recent }, ...sections];

/** The character a Unicode `emoji` shows as in `tone`. */
export const emojiChar = (emoji: Emoji, tone: SkinTone): string =>
    emoji.toned === undefined ? emoji.text : withTone(emoji.toned, tone);

/** The raised hand in `tone`, which stands for the tone. */
export const toneHand = (tone: SkinTone): string =>
    String.fromCodePoint(0x270B, ...tone === "default" ? [] : [0x1F3FB + tone - 1]);

const toneLabels = {
    default: "Default",
    1: "Light",
    2: "Medium-light",
    3: "Medium",
    4: "Medium-dark",
    5: "Dark",
} as const satisfies Record<SkinTone, string>;

/** The name of `tone`. */
export const toneLabel = (tone: SkinTone): string => toneLabels[tone];
