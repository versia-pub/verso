import { z } from "zod";
import { Account } from "./account.ts";

/**
 * Something people agree to follow on an instance.
 * @see https://docs.joinmastodon.org/entities/Rule/
 */
export const Rule = z.object({
    /** Not always a number. */
    id: z.string(),
    text: z.string(),
    /** More about the rule, or empty. */
    hint: z.string(),
    /** The text and hint in other languages, by language code. */
    translations: z.record(z.string(), z.object({ text: z.string(), hint: z.string() })),
});
export type Rule = z.infer<typeof Rule>;

/** Who may read a kind of timeline, without logging in or only once logged in. */
const FeedAccess = z.enum(["public", "authenticated", "disabled"]);

/**
 * An instance, as it describes itself to clients.
 * @see https://docs.joinmastodon.org/entities/Instance/
 */
export const Instance = z.object({
    domain: z.string(),
    title: z.string(),
    /** The Mastodon version the server is compatible with. Clients detect features by it. */
    version: z.string(),
    /** Where the server's source code is. */
    source_url: z.url(),
    /** A short paragraph, in plain text. */
    description: z.string(),
    usage: z.object({
        users: z.object({
            /** Local users active in the past four weeks. */
            active_month: z.int().min(0),
        }),
    }),
    thumbnail: z.object({
        url: z.url(),
        description: z.string(),
    }),
    /** The instance's icon, in sizes like `36x36`. */
    icon: z.array(z.object({ src: z.url(), size: z.string() })),
    /** ISO 639-1 codes. */
    languages: z.array(z.string()),
    configuration: z.object({
        urls: z.object({
            /** Where to open the streaming API's WebSocket. */
            streaming: z.url(),
        }),
        /** For Web Push subscriptions. */
        vapid: z.object({ public_key: z.string() }),
        accounts: z.object({
            max_featured_tags: z.int().min(0),
            max_pinned_statuses: z.int().min(0),
            max_display_name_length: z.int().min(0),
            max_note_length: z.int().min(0),
            max_avatar_description_length: z.int().min(0),
            max_header_description_length: z.int().min(0),
            max_profile_fields: z.int().min(0),
            profile_field_name_limit: z.int().min(0),
            profile_field_value_limit: z.int().min(0),
        }),
        statuses: z.object({
            max_characters: z.int().min(0),
            max_media_attachments: z.int().min(0),
            /** How many characters each link counts as, however long. */
            characters_reserved_per_url: z.int().min(0),
        }),
        media_attachments: z.object({
            supported_mime_types: z.array(z.string()),
            description_limit: z.int().min(0),
            /** In bytes. */
            image_size_limit: z.int().min(0),
            /** Width times height. */
            image_matrix_limit: z.int().min(0),
            video_size_limit: z.int().min(0),
            video_frame_rate_limit: z.int().min(0),
            video_matrix_limit: z.int().min(0),
        }),
        polls: z.object({
            max_options: z.int().min(0),
            max_characters_per_option: z.int().min(0),
            /** In seconds. */
            min_expiration: z.int().min(0),
            max_expiration: z.int().min(0),
        }),
        translation: z.object({ enabled: z.boolean() }),
        timelines_access: z.object({
            live_feeds: z.object({ local: FeedAccess, remote: FeedAccess }),
            hashtag_feeds: z.object({ local: FeedAccess, remote: FeedAccess }),
            trending_link_feeds: z.object({ local: FeedAccess, remote: FeedAccess }),
        }),
        /** Whether it federates only with instances it allows. */
        limited_federation: z.boolean(),
        /** Verso's own field. */
        permissions: z.object({
            /** Permission names, like `read:note`, for requests without a user. */
            anonymous: z.array(z.string()),
        }),
    }),
    registrations: z.object({
        /** Whether clients may offer to sign up. */
        enabled: z.boolean(),
        approval_required: z.boolean(),
        /** HTML displayed when sign-up is closed, or `null`. */
        message: z.string().nullable(),
        min_age: z.int().min(0).nullable(),
        reason_required: z.boolean().nullable(),
        /** A page elsewhere to sign up on, or `null`. */
        url: z.url().nullable(),
    }),
    /** Which version of Mastodon's API the server speaks, to detect features by. */
    api_versions: z.object({ mastodon: z.int().min(0) }),
    contact: z.object({
        /** Empty if there is none. */
        email: z.string(),
        account: Account.nullable(),
    }),
    rules: z.array(Rule),
});
export type Instance = z.infer<typeof Instance>;

/**
 * An instance as Mastodon described itself before 4.0. Older clients still read it.
 * @deprecated Use {@link Instance}.
 * @see https://docs.joinmastodon.org/entities/V1_Instance/
 */
export const V1Instance = z.object({
    /** The domain, not a URL. */
    uri: z.string(),
    title: z.string(),
    /** In plain text. */
    short_description: z.string(),
    /** In HTML. */
    description: z.string(),
    /** Empty if there is none. */
    email: z.string(),
    version: z.string(),
    urls: z.object({ streaming_api: z.url() }),
    stats: z.object({
        user_count: z.int().min(0),
        status_count: z.int().min(0),
        /** Other instances it has stored. */
        domain_count: z.int().min(0),
    }),
    thumbnail: z.url().nullable(),
    languages: z.array(z.string()),
    registrations: z.boolean(),
    approval_required: z.boolean(),
    invites_enabled: z.boolean(),
    configuration: z.object({
        accounts: z.object({ max_featured_tags: z.int().min(0) }),
        statuses: Instance.shape.configuration.shape.statuses,
        media_attachments: Instance.shape.configuration.shape.media_attachments.omit({
            description_limit: true,
        }),
        polls: Instance.shape.configuration.shape.polls,
    }),
    contact_account: Account.nullable(),
    rules: z.array(Rule),
});
export type V1Instance = z.infer<typeof V1Instance>;

/**
 * A longer text about the instance, for its about page.
 * @see https://docs.joinmastodon.org/entities/ExtendedDescription/
 */
export const ExtendedDescription = z.object({
    updated_at: z.iso.datetime({ offset: true }),
    /** In HTML. */
    content: z.string(),
});
export type ExtendedDescription = z.infer<typeof ExtendedDescription>;

/**
 * The instance's privacy policy.
 * @see https://docs.joinmastodon.org/entities/PrivacyPolicy/
 */
export const PrivacyPolicy = ExtendedDescription;
export type PrivacyPolicy = z.infer<typeof PrivacyPolicy>;

/**
 * The instance's terms of service. Mastodon 4.4 and later.
 * @see https://docs.joinmastodon.org/entities/TermsOfService/
 */
export const TermsOfService = z.object({
    /** The day they come, or came, into force, like `2026-10-01`. */
    effective_date: z.iso.date(),
    /** Whether they are in force now. */
    effective: z.boolean(),
    /** In HTML. */
    content: z.string(),
    /** The day newer terms come into force, or `null` if there are none. */
    succeeded_by: z.iso.date().nullable(),
});
export type TermsOfService = z.infer<typeof TermsOfService>;

/**
 * How active the instance was in a week. Every number is a string.
 * @see https://docs.joinmastodon.org/methods/instance/#activity
 */
export const WeeklyActivity = z.object({
    /** When the week started, at midnight UTC on a Monday, in seconds since the epoch. */
    week: z.string(),
    /** How many statuses local users posted. */
    statuses: z.string(),
    /** How many local users logged in. */
    logins: z.string(),
    /** How many local accounts were created. */
    registrations: z.string(),
});
export type WeeklyActivity = z.infer<typeof WeeklyActivity>;

/** A language statuses may be written in. */
export const Language = z.object({
    /** Its ISO 639 code, like `en`. */
    code: z.string(),
    /** Its name in English. */
    name: z.string(),
});
export type Language = z.infer<typeof Language>;

/**
 * An instance this one has blocked.
 * @see https://docs.joinmastodon.org/entities/DomainBlock/
 */
export const DomainBlock = z.object({
    /** The domain, perhaps with some of its characters hidden. */
    domain: z.string(),
    /** The domain's SHA-256 hash. */
    digest: z.string(),
    /** How it is blocked. */
    severity: z.enum(["silence", "suspend"]),
    /** Why it is blocked, if the instance says. */
    comment: z.string().nullish(),
});
export type DomainBlock = z.infer<typeof DomainBlock>;
