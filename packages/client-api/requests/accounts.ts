import { z } from "zod";
import { type Body, Flag, Text } from "./fields.ts";

/** Mastodon's limit on the length of an account note, in code points. */
export const accountNoteLimit = 2000;

/** The longest a mute may last, as on Versia Server: five years, in seconds. */
const longestMute = 5 * 365 * 24 * 60 * 60;

/**
 * The body of a request that follows an account. Omitted options stay as they were, and an empty
 * list of languages means all of them.
 * @see https://docs.joinmastodon.org/methods/accounts/#follow
 */
export const AccountFollow = z.object({
    reblogs: Flag.optional(),
    notify: Flag.optional(),
    languages: z.array(z.string().regex(/^[a-z]{2}$/)).optional(),
});
export type AccountFollow = Body<typeof AccountFollow>;

/**
 * The body of a request that mutes an account.
 * @see https://docs.joinmastodon.org/methods/accounts/#mute
 */
export const AccountMute = z.object({
    notifications: Flag.default(true).meta({
        description: "Mute notifications in addition to statuses? Defaults to true.",
    }),
    duration: z.coerce.number<number | string>().int().min(0).max(longestMute).default(0).meta({
        description: "How long the mute should last, in seconds. Defaults to 0 (indefinite).",
    }),
});
export type AccountMute = Body<typeof AccountMute>;

/**
 * The body of a request that sets what the viewer notes about an account.
 * @see https://docs.joinmastodon.org/methods/accounts/#note
 */
export const AccountNote = z.object({
    comment: Text(accountNoteLimit).default("").meta({
        description: "The comment to be set on that user. Provide an empty string or leave out " +
            "this parameter to clear the currently set note.",
    }),
});
