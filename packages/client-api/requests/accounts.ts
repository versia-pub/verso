import { z } from "zod";
import { type Body, Flag, Strings, Text } from "./fields.ts";
import type { Limits, MediaLimits } from "./limits.ts";
import { MediaDescription } from "./media.ts";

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

/** How many images may be drawn over an avatar. */
const maxAvatarOverlays = 4;

/** The days in each month of a leap year, which a birthday without a year may be any day of. */
const leapMonthDays = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Whether `year` has a 29th of February. */
const isLeapYear = (year: number) => year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);

/** A birthday as Versia has it: `YYYY-MM-DD` that is a real date, or `--MM-DD` without a year. */
const Birthday = z.string().refine((birthday) => {
    if (birthday === "") return true;

    const [, year, month, day] = /^(?:(\d{4})|-)-(\d{2})-(\d{2})$/.exec(birthday) ?? [];
    if (month === undefined) return false;

    const days = leapMonthDays[Number(month) - 1];
    if (days === undefined) return false;

    const most = month === "02" && year !== undefined && !isLeapYear(Number(year)) ? 28 : days;

    return Number(day) >= 1 && Number(day) <= most;
}, { error: "Must be a date like 2000-12-31, or --12-31 without the year" });

/** The canonical form of the time zone `name`, or `undefined` if it isn't one. */
const canonicalTimeZone = (name: string) => {
    try {
        const zone = new Intl.DateTimeFormat("en", { timeZone: name }).resolvedOptions().timeZone;
        // Intl also takes offsets like "+01:00", which aren't IANA names.
        return /^[+-]/.test(zone) ? undefined : zone;
    } catch {
        return undefined;
    }
};

/** An IANA time zone in its canonical case, or empty for none. */
const Timezone = z.string().transform((name, ctx) => {
    const zone = name === "" ? "" : canonicalTimeZone(name);
    if (zone !== undefined) return zone;

    ctx.addIssue({ code: "custom", message: "Must be an IANA time zone, like America/New_York" });
    return z.NEVER;
});

/** The canonical form of the BCP 47 language tag `tag`, or `undefined` if it isn't one. */
const canonicalTag = (tag: string) => {
    try {
        return Intl.getCanonicalLocales(tag)[0];
    } catch {
        return undefined;
    }
};

/** Pronouns by BCP 47 language tag, with the tags in canonical form, within `limits`. */
const Pronouns = (limits: Limits) =>
    z.record(z.string(), Text(limits.field_name))
        // Blank values are dropped when stored, so they don't count.
        .refine(
            (pronouns) =>
                Object.values(pronouns).filter((value) => value.trim() !== "").length <=
                    limits.fields,
            {
                error: `At most ${limits.fields} languages`,
            },
        )
        .transform((pronouns, ctx) => {
            const canonical: Record<string, string> = {};

            for (const [tag, value] of Object.entries(pronouns)) {
                const language = canonicalTag(tag);
                if (language === undefined) {
                    ctx.addIssue({
                        code: "custom",
                        path: [tag],
                        message: "Must be a BCP 47 language tag, like en",
                    });
                    continue;
                }
                if (language in canonical) {
                    ctx.addIssue({
                        code: "custom",
                        path: [tag],
                        message: `Must not repeat the language ${language}`,
                    });
                    continue;
                }

                canonical[language] = value;
            }

            return canonical;
        });

/**
 * The body of a request that changes the viewer's profile and settings, within `limits`, with
 * pictures at most as large as `media` allows uploads to be. Omitted fields stay as they were.
 * Quote policies are accepted but not stored; Verso doesn't restrict quotes.
 * @see https://docs.joinmastodon.org/methods/accounts/#update_credentials
 */
// deno-lint-ignore explicit-module-boundary-types -- the client derives its types from the schema
export const AccountCredentialsUpdate = (media: MediaLimits, limits: Limits) => {
    const Picture = z.file().max(media.max_upload_bytes, {
        error: `Must be at most ${media.max_upload_bytes} bytes`,
    });

    const ProfileField = z.object({
        name: Text(limits.field_name).default(""),
        value: Text(limits.field_value).default(""),
    });

    return z.object({
        display_name: Text(limits.display_name).optional(),
        note: Text(limits.note).optional(),
        locked: Flag.optional(),
        bot: Flag.optional(),
        discoverable: Flag.optional(),
        indexable: Flag.optional(),
        hide_collections: Flag.optional(),
        attribution_domains: Strings.optional(),
        avatar: Picture.optional(),
        avatar_description: MediaDescription(limits).optional(),
        header: Picture.optional(),
        header_description: MediaDescription(limits).optional(),
        pronouns: Pronouns(limits).optional(),
        birthday: Birthday.optional(),
        location: Text(limits.field_value).optional(),
        timezone: Timezone.optional(),
        avatar_overlays: z.array(Picture).min(1).max(maxAvatarOverlays, {
            error: `At most ${maxAvatarOverlays} overlays`,
        }).optional(),
        avatar_mask: Picture.optional(),
        background: Picture.optional(),
        audio: Picture.optional(),
        /** An array, or an object by index, as forms send it; either way in order. */
        fields_attributes: z.union([
            z.array(ProfileField),
            z.record(z.string().regex(/^\d+$/), ProfileField).transform(Object.values),
        ])
            .refine((fields) => fields.length <= limits.fields, {
                error: `At most ${limits.fields} fields`,
            })
            .optional(),
        source: z.object({
            privacy: z.enum(["public", "unlisted", "private"]).optional(),
            sensitive: Flag.optional(),
            language: z.union([z.literal(""), z.string().regex(/^[a-z]{2}$/)]).optional(),
        }).optional(),
    });
};
export type AccountCredentialsUpdate = Body<ReturnType<typeof AccountCredentialsUpdate>>;

/**
 * The body of a request that changes the viewer's profile: what {@link AccountCredentialsUpdate}
 * does, except the defaults for new statuses, and which tabs the profile shows.
 * @see https://docs.joinmastodon.org/methods/profile/#update
 */
// deno-lint-ignore explicit-module-boundary-types -- the client derives its types from the schema
export const ProfileUpdate = (media: MediaLimits, limits: Limits) =>
    AccountCredentialsUpdate(media, limits).omit({ source: true }).extend({
        show_media: Flag.optional(),
        show_media_replies: Flag.optional(),
        show_featured: Flag.optional(),
    });
export type ProfileUpdate = Body<ReturnType<typeof ProfileUpdate>>;

/** Settings for Verso's web app, which only it reads. */
export const WebPreferencesSave = z.record(z.string(), z.unknown());
export type WebPreferencesSave = Body<typeof WebPreferencesSave>;
