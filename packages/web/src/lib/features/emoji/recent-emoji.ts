/**
 * The emoji an account used most recently, kept on this device.
 * @module
 */
import { z } from "zod";
import type { KeyValueStore } from "../../session/context.ts";
import { lenientArray, type Stored, stored } from "../../session/stored.ts";
import type { Emoji } from "./emoji-catalog.ts";

/** The most emoji kept. */
const maxRecent = 32;

// Per account, as each can use different custom emoji.
const keyFor = (accountId: string): string => `verso.recent-emoji.${accountId}`;

const Recent = z.object({
    shortcode: z.string(),
    label: z.string().optional(),
    text: z.string(),
    url: z.string().optional(),
}).transform((emoji): Emoji => ({
    shortcode: emoji.shortcode,
    label: emoji.label ?? emoji.shortcode,
    text: emoji.text,
    ...emoji.url === undefined ? {} : { url: emoji.url },
}));

/** The emoji the account used last, the latest first, leaving out whatever isn't an emoji. */
export const recentEmoji = (store: KeyValueStore, accountId: string): Stored<Emoji[]> =>
    stored(store, keyFor(accountId), lenientArray(Recent), []);

/** What is kept of `emoji`: what shows it again, without the skin tone variants. */
const kept = ({ shortcode, label, text, url }: Emoji): Emoji => ({
    shortcode,
    label,
    text,
    ...url === undefined ? {} : { url },
});

/** `list` with `emoji` first, in place of the one with the same `text`, and the latest 32 kept. */
export const withRecent = (
    list: readonly Emoji[],
    emoji: Emoji,
): Emoji[] =>
    [emoji, ...list.filter(({ text }) => text !== emoji.text)].slice(0, maxRecent).map(kept);
