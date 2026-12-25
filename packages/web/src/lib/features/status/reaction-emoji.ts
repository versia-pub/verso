/**
 * The reaction a picked emoji makes.
 * @module
 */
import type { ReactionEmoji } from "../../store/reaction-actions.ts";
import type { Emoji } from "../emoji/emoji-catalog.ts";

/** A Unicode emoji goes by its character, and a custom one by its shortcode, with no colons. */
export const reactionEmojiOf = ({ shortcode, text, url }: Emoji): ReactionEmoji =>
    url === undefined ? { name: text } : { name: shortcode, url };
