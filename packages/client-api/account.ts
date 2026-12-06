import { z } from "zod";
import { CustomEmoji } from "./custom_emoji.ts";
import { AccountRole, Role } from "./role.ts";
import { FeaturedTag } from "./tag.ts";

/**
 * A name and value pair on a profile, like a website.
 * @see https://docs.joinmastodon.org/entities/Account/#Field
 */
export const Field = z.object({
    name: z.string(),
    /** HTML. */
    value: z.string(),
    /** When a `rel="me"` link back from the value's page was found, or `null` if not. */
    verified_at: z.iso.datetime().nullable(),
});
export type Field = z.infer<typeof Field>;

/**
 * Who can see a status: `public` is everyone, `unlisted` is everyone but left out of public
 * timelines, `private` is followers, and `direct` is mentioned users.
 */
export const Visibility = z.enum(["public", "unlisted", "private", "direct"]);
export type Visibility = z.infer<typeof Visibility>;

/** Who is approved for something in general, like to feature an account or quote a status. */
export const ApprovedAudiences = z.array(
    z.enum(["public", "followers", "following", "unsupported_policy"]),
);

/**
 * Who may feature an account in a collection, and whether the viewer may.
 * @see https://docs.joinmastodon.org/entities/FeatureApproval/
 */
export const FeatureApproval = z.object({
    /** Who is accepted without the account's owner reviewing it. */
    automatic: ApprovedAudiences,
    /** Who is accepted once the account's owner reviews it. */
    manual: ApprovedAudiences,
    /** `unknown` and `missing` mean the same as `denied`. */
    current_user: z.enum(["automatic", "manual", "denied", "unknown", "missing"]),
});
export type FeatureApproval = z.infer<typeof FeatureApproval>;

/**
 * A local or remote user, as anyone sees them.
 * @see https://docs.joinmastodon.org/entities/Account/
 */
export const Account = z.object({
    id: z.string(),
    /** Without the domain. */
    username: z.string(),
    /** `username` for local accounts, and `username@domain` for remote ones. */
    acct: z.string(),
    /** The profile's web page, which is `uri` if it has none. */
    url: z.url(),
    /** The account's id in the federation protocol. */
    uri: z.url(),
    display_name: z.string(),
    /** The bio, as HTML. */
    note: z.string(),
    avatar: z.url(),
    /** The avatar, not animated. */
    avatar_static: z.url(),
    avatar_description: z.string(),
    header: z.url(),
    header_static: z.url(),
    header_description: z.string(),
    /** Whether follow requests wait for approval. */
    locked: z.boolean(),
    fields: z.array(Field),
    /** The custom emojis used in the display name, bio and fields. */
    emojis: z.array(CustomEmoji),
    bot: z.boolean(),
    group: z.boolean(),
    /** Whether it may be suggested to others and listed in the directory. */
    discoverable: z.boolean().nullable(),
    /** Whether its public statuses may appear in search results. */
    indexable: z.boolean(),
    /** Whether search engines should leave its pages out. Only local accounts have it. */
    noindex: z.boolean().nullable().optional(),
    /** The account its user moved to, if they did. */
    get moved(): z.ZodOptional<z.ZodNullable<typeof Account>> {
        return Account.nullable().optional();
    },
    /** Present, and `true`, only for memorial accounts. */
    memorial: z.literal(true).optional(),
    /** Present, and `true`, only for suspended accounts. */
    suspended: z.literal(true).optional(),
    /** Present, and `true`, only for accounts hidden behind a warning. */
    limited: z.literal(true).optional(),
    /** At midnight UTC on the day, rather than the exact time. */
    created_at: z.iso.datetime(),
    /** The day of its newest status, like `2026-01-31`, or `null` if it has none. */
    last_status_at: z.iso.date().nullable(),
    statuses_count: z.int().min(0),
    followers_count: z.int().min(0),
    following_count: z.int().min(0),
    /** Whether its followers and following are hidden from others. */
    hide_collections: z.boolean().nullable(),
    /** Whether its profile has a media tab. */
    show_media: z.boolean(),
    /** Whether that tab includes replies. */
    show_media_replies: z.boolean(),
    /** Whether its profile has a tab of featured accounts and hashtags. */
    show_featured: z.boolean(),
    /** The roles displayed on its profile, or `null` for remote accounts. */
    roles: z.array(AccountRole).nullable(),
    feature_approval: FeatureApproval,
    /** Present, and `true`, when its `acct` can't be validated, so may not work elsewhere. */
    invalid_handle: z.literal(true).optional(),
    /**
     * The pronouns it uses, as plain text by BCP 47 language tag, like `{ "en": "she/her" }`.
     * Verso's own, from Versia's Profile extension.
     */
    pronouns: z.record(z.string(), z.string()).optional(),
    /**
     * Its birthday, as `YYYY-MM-DD` or `--MM-DD` without the year.
     * Verso's own, from Versia's Profile extension.
     */
    birthday: z.string().nullable().optional(),
    /**
     * Where it says it is, as plain text.
     * Verso's own, from Versia's Profile extension.
     */
    location: z.string().nullable().optional(),
    /**
     * Its time zone, as an IANA name like `America/New_York`.
     * Verso's own, from Versia's Profile extension.
     */
    timezone: z.string().nullable().optional(),
    /**
     * The images drawn over its avatar, topmost first.
     * Verso's own, from Versia's Decorations extension.
     */
    avatar_overlays: z.array(z.url()).optional(),
    /**
     * The image that masks its avatar's shape.
     * Verso's own, from Versia's Decorations extension.
     */
    avatar_mask: z.url().nullable().optional(),
    /**
     * The image behind its profile.
     * Verso's own, from Versia's Decorations extension.
     */
    background: z.url().nullable().optional(),
    /**
     * The sound played on its profile.
     * Verso's own, from Versia's Decorations extension.
     */
    audio: z.url().nullable().optional(),
});
// Written out, since inferring `moved` through the getter gives `{}` in some check orders.
export type Account = Omit<z.infer<typeof Account>, "moved"> & { moved?: Account | null };

/**
 * Enough of an account to show its avatar. Grouped notifications have these for the accounts beyond
 * each group's first, when asked for `partial_avatars`.
 * @see https://docs.joinmastodon.org/entities/Account/#PartialAccountWithAvatar
 */
export const PartialAccountWithAvatar = Account.pick({
    id: true,
    acct: true,
    url: true,
    avatar: true,
    avatar_static: true,
    locked: true,
    bot: true,
});
export type PartialAccountWithAvatar = z.infer<typeof PartialAccountWithAvatar>;

/**
 * An account's settings as its owner wrote them, which they read and change through the API.
 * @see https://docs.joinmastodon.org/entities/Account/#source
 */
export const AccountSource = z.object({
    /** The bio, as plain text. */
    note: z.string(),
    fields: z.array(Field),
    /** The default visibility of new statuses. */
    privacy: Visibility,
    /** Whether new statuses are marked sensitive by default. */
    sensitive: z.boolean(),
    /** The default language of new statuses, as an ISO 639-1 code, or empty for none. */
    language: z.string(),
    /** How many follow requests are waiting. */
    follow_requests_count: z.int().min(0),
    hide_collections: z.boolean().nullable(),
    discoverable: z.boolean().nullable(),
    indexable: z.boolean(),
    /** The websites that may credit the account as an author. */
    attribution_domains: z.array(z.string()),
    /** Who may quote new statuses by default. */
    quote_policy: z.enum(["public", "followers", "nobody"]),
});
export type AccountSource = z.infer<typeof AccountSource>;

/**
 * The viewer's own account, with its settings.
 * @see https://docs.joinmastodon.org/entities/Account/#CredentialAccount
 */
export const CredentialAccount = Account.extend({
    source: AccountSource,
    role: Role,
    /**
     * Permission names, like `roles` or `owner:account`: what every user may do and what the
     * account's roles add. Verso's own field.
     */
    permissions: z.array(z.string()),
});
export type CredentialAccount = z.infer<typeof CredentialAccount>;

/**
 * A name and value pair on the viewer's own profile, as they wrote it.
 * @see https://docs.joinmastodon.org/entities/Profile/#fields
 */
export const ProfileField = z.object({
    name: z.string(),
    value: z.string(),
    /** When a `rel="me"` link back from the value's page was found, or `null` if not. */
    verified_at: z.iso.datetime().nullable(),
});
export type ProfileField = z.infer<typeof ProfileField>;

/**
 * The viewer's own profile, as they wrote it, for editing. Mastodon 4.5 and later.
 * @see https://docs.joinmastodon.org/entities/Profile/
 */
export const Profile = z.object({
    id: z.string(),
    display_name: z.string(),
    /** The bio, in plain text. */
    note: z.string(),
    fields: z.array(ProfileField),
    /** The bio, as HTML. */
    formatted_note: z.string(),
    /** The fields, with HTML values. */
    formatted_fields: z.array(ProfileField),
    /** The avatar, or `null` if the account has none of its own. */
    avatar: z.url().nullable(),
    avatar_static: z.url().nullable(),
    avatar_description: z.string(),
    /** The header, or `null` if the account has none of its own. */
    header: z.url().nullable(),
    header_static: z.url().nullable(),
    header_description: z.string(),
    locked: z.boolean(),
    bot: z.boolean(),
    discoverable: z.boolean().nullable(),
    indexable: z.boolean(),
    hide_collections: z.boolean().nullable(),
    show_media: z.boolean(),
    show_media_replies: z.boolean(),
    show_featured: z.boolean(),
    /** The websites that may credit the account as an author. */
    attribution_domains: z.array(z.string()),
    featured_tags: z.array(FeaturedTag),
    ...Account.pick({
        pronouns: true,
        birthday: true,
        location: true,
        timezone: true,
        avatar_overlays: true,
        avatar_mask: true,
        background: true,
        audio: true,
    }).shape,
});
export type Profile = z.infer<typeof Profile>;

/**
 * An account the viewer mutes, with when the mute ends.
 * @see https://docs.joinmastodon.org/entities/Account/#mute_expires_at
 */
export const MutedAccount = Account.extend({
    /** When the viewer's mute of the account ends, or `null` if it doesn't. */
    mute_expires_at: z.iso.datetime().nullable(),
});
export type MutedAccount = z.infer<typeof MutedAccount>;

/**
 * The accounts the viewer follows that follow an account.
 * @see https://docs.joinmastodon.org/entities/FamiliarFollowers/
 */
export const FamiliarFollowers = z.object({
    /** The id of the account they follow. */
    id: z.string(),
    accounts: z.array(Account),
});
export type FamiliarFollowers = z.infer<typeof FamiliarFollowers>;
