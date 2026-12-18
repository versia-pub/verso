import { z } from "zod";
import { type Body, Flag, Text } from "./fields.ts";
import type { Limits, MediaLimits } from "./limits.ts";
import { MediaDescription } from "./media.ts";

/** A custom emoji's name, without the colons around it, as Mastodon finds it in text. */
export const shortcodePattern = "[a-zA-Z0-9_]{2,}";

/**
 * An emoji's fields, as Versia Server's routes take them. The picture is at most as large as
 * `media` allows. The shortcode is one that text can use, and at most as long as Versia Server
 * allows.
 */
const emojiFields = (media: MediaLimits, limits: Limits) => ({
    shortcode: z.string()
        .regex(new RegExp(`^${shortcodePattern}$`), {
            error: "Must be at least 2 letters, digits or underscores",
        })
        .max(100),
    element: z.file().max(media.max_emoji_bytes, {
        error: `Must be at most ${media.max_emoji_bytes} bytes`,
    }).meta({ description: "The emoji's picture." }),
    category: Text(64).optional(),
    alt: MediaDescription(limits).optional(),
});

/**
 * The body of a request that adds a custom emoji. Making it global needs the `emojis` permission.
 * @see https://github.com/versia-pub/server/tree/main/packages/api/routes/api/v1/emojis
 */
// deno-lint-ignore explicit-module-boundary-types -- the client derives its types from the schema
export const EmojiCreate = (media: MediaLimits, limits: Limits) =>
    z.object({ ...emojiFields(media, limits), global: Flag.default(false) });
export type EmojiCreate = Body<ReturnType<typeof EmojiCreate>>;

/**
 * The body of a request that changes a custom emoji. What is omitted stays as it was.
 * @see https://github.com/versia-pub/server/tree/main/packages/api/routes/api/v1/emojis
 */
// deno-lint-ignore explicit-module-boundary-types -- the client derives its types from the schema
export const EmojiUpdate = (media: MediaLimits, limits: Limits) =>
    z.object({ ...emojiFields(media, limits), global: Flag }).partial();
export type EmojiUpdate = Body<ReturnType<typeof EmojiUpdate>>;
