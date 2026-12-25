import type {
    CredentialAccount,
    GroupedNotificationsResults,
    MediaAttachment,
    Notification,
    NotificationGroup,
    Relationship,
    Status,
    Tag,
} from "./mod.ts";
import { account } from "../../../../client-api/testing.ts";

/** An account's own view, as the server sends it, for tests. */
export const credentialAccount = (
    fields: Partial<CredentialAccount> = {},
): CredentialAccount => ({
    ...account,
    source: {
        note: "Hi",
        fields: account.fields,
        privacy: "public",
        sensitive: false,
        language: "",
        follow_requests_count: 0,
        hide_collections: false,
        discoverable: true,
        indexable: true,
        attribution_domains: [],
        quote_policy: "public",
    },
    role: {
        id: "-99",
        name: "",
        color: "",
        permissions: "0",
        highlighted: false,
        collection_limit: 0,
    },
    permissions: [],
    ...fields,
});

/** A status as a server sends it, for tests. */
export const status = (fields: Partial<Status> = {}): Status => ({
    id: "10",
    uri: "https://social.example/.versia/v0.7/entities/Note/10",
    created_at: "2026-02-01T00:00:00.000Z",
    account,
    content: "<p>Hello</p>",
    visibility: "public",
    sensitive: false,
    spoiler_text: "",
    media_attachments: [],
    mentions: [],
    tags: [],
    emojis: [],
    reactions: [],
    reblogs_count: 0,
    favourites_count: 0,
    replies_count: 0,
    quotes_count: 0,
    url: "https://social.example/@alice/10",
    in_reply_to_id: null,
    in_reply_to_account_id: null,
    reblog: null,
    quote: null,
    quote_approval: { automatic: ["public"], manual: [], current_user: "unknown" },
    poll: null,
    card: null,
    language: null,
    text: null,
    edited_at: null,
    ...fields,
});

/** A tag nobody used in the past week, as a server sends it, for tests. */
export const tag = (fields: Partial<Tag> = {}): Tag => ({
    id: "30",
    name: "linocut",
    url: "https://social.example/tags/linocut",
    history: [],
    ...fields,
});

/** A notification as a server sends it, for tests. */
export const notification = (fields: Partial<Notification> = {}): Notification => ({
    id: "20",
    type: "favourite",
    group_key: "ungrouped-20",
    created_at: "2026-02-01T00:00:00.000Z",
    account,
    ...fields,
});

/** A notification group as a server sends it, for tests. */
export const notificationGroup = (fields: Partial<NotificationGroup> = {}): NotificationGroup => ({
    group_key: "ungrouped-20",
    notifications_count: 1,
    type: "favourite",
    most_recent_notification_id: "20",
    sample_account_ids: [account.id],
    ...fields,
});

/** A page of notification groups as a server sends it, for tests. */
export const groupResults = (
    fields: Partial<GroupedNotificationsResults> = {},
): GroupedNotificationsResults => ({
    accounts: [account],
    statuses: [],
    notification_groups: [],
    ...fields,
});

/** A processed media attachment as a server sends it, for tests. */
export const mediaAttachment = (fields: Partial<MediaAttachment> = {}): MediaAttachment => ({
    id: "m1",
    type: "image",
    url: "https://social.example/media/m1.png",
    preview_url: "https://social.example/media/m1-small.png",
    remote_url: null,
    meta: null,
    description: null,
    blurhash: null,
    ...fields,
});

/** A relationship with nobody, as a server sends it, for tests. */
export const relationship = (fields: Partial<Relationship> = {}): Relationship => ({
    id: "2",
    following: false,
    showing_reblogs: true,
    notifying: false,
    languages: null,
    followed_by: false,
    blocking: false,
    blocked_by: false,
    muting: false,
    muting_notifications: false,
    muting_expires_at: null,
    requested: false,
    requested_by: false,
    domain_blocking: false,
    endorsed: false,
    note: "",
    ...fields,
});
