/**
 * The sections of the config file that stand on their own, which `Config` assembles.
 * @module
 */
import { Permission } from "@versia/client-api";
import { v0_7 } from "@versia/protocol";
import { z } from "zod";

/** Whether a login's claim contains a value. */
const ClaimTest = z.strictObject({ claim: z.string().min(1), contains: z.string().min(1) });

export type ClaimTest = z.infer<typeof ClaimTest>;

const Registration = z.union([z.enum(["open", "closed"]), ClaimTest]);

const RoleRule = ClaimTest.extend({ role: z.string().min(1) });

export const Issuer = z.strictObject({
    name: z.string().min(1),
    url: z.url({ protocol: /^https$/, error: "Must be an https URL" }),
    client_id: z.string().min(1),
    client_secret: z.string().min(1),
    username_claim: z.string().min(1).default("preferred_username"),
    scopes: z.array(z.string().regex(/^\S+$/, { error: "A scope can't contain spaces" }))
        .default([]),
    registration: Registration.default("closed"),
    roles: z.array(RoleRule).default([]),
});

export const Origin = z.url({ protocol: /^https?$/ })
    .refine((url) => new URL(url).origin === url.replace(/\/$/, ""), {
        error: "Must be an origin, such as http://localhost:8080, with no path",
    })
    .transform((url) => new URL(url).origin);

export const Limits = z.strictObject({
    display_name: z.int().min(1).default(60),
    note: z.int().min(1).default(10_000),
    fields: z.int().min(0).default(16),
    field_name: z.int().min(1).default(255),
    field_value: z.int().min(1).default(255),
    status: z.int().min(1).default(10_000),
    attachments: z.int().min(0).default(16),
    /** At most 150, so a deleted status's mentions fit in the message that streams its deletion. */
    mentions: z.int().min(0).max(150).default(100),
    media_description: z.int().min(1).default(4000),
    poll_options: z.int().min(2).default(20),
    poll_option: z.int().min(1).default(60),
    poll_min_seconds: z.int().min(1).default(300),
    poll_max_seconds: z.int().min(1).default(2_629_746),
})
    .refine((limits) => limits.poll_min_seconds <= limits.poll_max_seconds, {
        error: "poll_min_seconds can't be more than poll_max_seconds",
        path: ["poll_min_seconds"],
    })
    .prefault({});

export type Limits = z.infer<typeof Limits>;

const Document = z.strictObject({
    text: z.string().trim().min(1),
    updated: z.date({ error: "Must be a date, such as 2026-10-01, without quotes" }),
});

const Audience = z.enum(["none", "users", "all"]);

export const Instance = z.strictObject({
    name: z.string().trim().min(1).optional(),
    description: z.string().trim().default(""),
    /** The path of a square PNG. */
    icon: z.string().min(1).optional(),
    /** The path of a wide picture, shown where the instance is introduced. */
    thumbnail: z.string().min(1).optional(),
    contact: z.strictObject({
        email: z.email().optional(),
        account: z.string().min(1).optional(),
    }).prefault({}),
    rules: z.array(
        z.strictObject({
            id: z.string().trim().min(1),
            text: z.string().trim().min(1),
            hint: z.string().trim().default(""),
            translations: z.record(
                z.string().min(1),
                z.strictObject({
                    text: z.string().trim().min(1),
                    hint: z.string().trim().default(""),
                }),
            ).default({}),
        }),
    ).superRefine((rules, ctx) => {
        const seen = new Set<string>();
        for (const [index, rule] of rules.entries()) {
            if (seen.has(rule.id)) {
                ctx.addIssue({
                    code: "custom",
                    path: [index, "id"],
                    message: `Rule ids must be unique: "${rule.id}" appears twice`,
                });
            }
            seen.add(rule.id);
        }
    }).default([]),
    extended_description: Document.optional(),
    privacy_policy: Document.optional(),
    terms_of_service: Document.optional(),
    show_peers: z.boolean().default(true),
    show_activity: z.boolean().default(true),
    show_blocks: Audience.default("none"),
    show_block_reasons: Audience.default("none"),
    show_trends: z.boolean().default(true),
    trendable_by_default: z.boolean().default(false),
    suggested_accounts: z.array(z.string().min(1)).default([]),
}).prefault({});

/** What anyone may read, with or without a user. */
const publicReads: Permission[] = [
    "read:account",
    "read:account_follows",
    "read:note",
    "read:note_likes",
    "read:note_boosts",
    "read:reaction",
];

export const Permissions = z.strictObject({
    anonymous: z.array(Permission).default([...publicReads, "search"]),
    default: z.array(Permission).default([
        ...publicReads,
        "read:emoji",
        "search",
        "owner:account",
        "owner:block",
        "owner:bookmark",
        "owner:boost",
        "owner:emoji",
        "owner:filter",
        "owner:follow",
        "owner:like",
        "owner:list",
        "owner:media",
        "owner:mute",
        "owner:note",
        "owner:notification",
        "owner:reaction",
        "owner:report",
    ]),
}).prefault({});

export type Permissions = z.infer<typeof Permissions>;

/** A remote instance's domain, in the form signatures name it. */
export const DomainName = z.string().transform((domain, ctx) => {
    const canonical = v0_7.canonicalizeDomain(domain);
    if (canonical === undefined) ctx.addIssue({ code: "custom", message: "Must be a domain name" });
    return canonical ?? domain;
});

const S3Storage = z.strictObject({
    endpoint: z.url({ protocol: /^https?$/ }),
    region: z.string().min(1),
    bucket: z.string().regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, {
        error: "Must be a bucket name, such as verso-media",
    }),
    prefix: z.string()
        .regex(/^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*\/?$/, {
            error: "Must be a path such as verso/media, of letters, digits, dots, - and _",
        })
        .transform((prefix) => prefix.replace(/\/$/, ""))
        .optional(),
    access_key_id: z.string().min(1),
    secret_access_key: z.string().min(1),
    public_url: z.url({ protocol: /^https?$/ }).optional(),
    timeout_seconds: z.int().min(1).default(120),
});

/** Both are optional, rather than a union, so a mistake in either is reported where it is. */
export const FileStorage = z.strictObject({
    filesystem: z.string().min(1).optional(),
    s3: S3Storage.optional(),
}).transform((storage, ctx): { filesystem: string } | { s3: z.infer<typeof S3Storage> } => {
    if (storage.filesystem !== undefined && storage.s3 === undefined) {
        return { filesystem: storage.filesystem };
    }
    if (storage.s3 !== undefined && storage.filesystem === undefined) return { s3: storage.s3 };

    ctx.addIssue({ code: "custom", message: 'Set exactly one of "filesystem" or "s3"' });
    return z.NEVER;
});

export const MediaLimits = z.strictObject({
    max_pixels: z.int().min(1).default(8_294_400),
    max_upload_bytes: z.int().min(1).default(16 * 1024 * 1024),
    max_file_bytes: z.int().min(1).default(99 * 1024 * 1024),
    max_emoji_bytes: z.int().min(1).default(256 * 1024),
});

export type MediaLimits = z.infer<typeof MediaLimits>;

export const StreamingLimits = z.strictObject({
    sockets_per_account: z.int().min(1).default(10),
    subscriptions: z.int().min(1).default(100),
    tag_length: z.int().min(1).default(100),
}).prefault({});

export type StreamingLimits = z.infer<typeof StreamingLimits>;

export const FeedAccess = z.enum(["public", "authenticated", "disabled"]);

export type FeedAccess = z.infer<typeof FeedAccess>;

const feeds = (topic: boolean) =>
    z.strictObject({
        local: (topic ? FeedAccess.exclude(["disabled"]) : FeedAccess).default("public"),
        remote: FeedAccess.default("public"),
    }).prefault({});

export const TimelinesAccess = z.strictObject({
    live_feeds: feeds(false),
    topic_feeds: feeds(true),
}).prefault({});

export type TimelinesAccess = z.infer<typeof TimelinesAccess>;

export const SearchLimits = z.strictObject({
    query_length: z.int().min(1).default(500),
    max_offset: z.int().min(0).default(10_000),
}).prefault({});

export type SearchLimits = z.infer<typeof SearchLimits>;

export const PushSettings = z.strictObject({
    timeout_seconds: z.int().min(1).default(10),
}).prefault({});
