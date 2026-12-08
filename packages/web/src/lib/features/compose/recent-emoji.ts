/**
 * The emoji an account used most recently, kept on this device.
 * @module
 */
import { z } from "zod";
import type { KeyValueStore } from "../../session/context.ts";
import { lenientArray, type Stored, stored } from "../../session/stored.ts";
import type { EmojiSuggestion } from "./suggestions.ts";

/** The most emoji kept. */
const maxRecent = 32;

// Per account, as each can use different custom emoji.
const keyFor = (accountId: string): string => `verso.recent-emoji.${accountId}`;

const Recent = z.union([
    z.object({ shortcode: z.string(), text: z.string(), url: z.string() }),
    z.object({ shortcode: z.string(), text: z.string(), unicode: z.string() }),
]).transform((emoji): EmojiSuggestion => ({ kind: "emoji", ...emoji }));

/** The emoji the account used last, the latest first, leaving out whatever isn't an emoji. */
export const recentEmoji = (store: KeyValueStore, accountId: string): Stored<EmojiSuggestion[]> =>
    stored(store, keyFor(accountId), lenientArray(Recent), []);

/** What is kept of `emoji`: what shows it again, a picture for a custom one or a character. */
const kept = ({ shortcode, text, url, unicode }: EmojiSuggestion): EmojiSuggestion =>
    url !== undefined
        ? { kind: "emoji", shortcode, text, url }
        : { kind: "emoji", shortcode, text, unicode };

/** `list` with `emoji` first, in place of the one with the same `text`, and the latest 32 kept. */
export const withRecent = (
    list: readonly EmojiSuggestion[],
    emoji: EmojiSuggestion,
): EmojiSuggestion[] =>
    [emoji, ...list.filter(({ text }) => text !== emoji.text)].slice(0, maxRecent).map(kept);
