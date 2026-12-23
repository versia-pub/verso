import { assertEquals, assertFalse } from "@std/assert";
import { ExtendedDescription, Instance, TermsOfService, V1Instance } from "./instance.ts";

/** An instance as Verso describes itself. */
const instance = {
    domain: "social.example",
    title: "Example Social",
    version: "4.7.0 (compatible; Verso 0.0.0)",
    source_url: "https://github.com/versia-pub/verso",
    description: "",
    usage: { users: { active_month: 0 } },
    thumbnail: { url: "https://social.example/instance/thumbnail.png", description: "A pattern" },
    icon: [],
    languages: [],
    configuration: {
        urls: { streaming: "wss://social.example" },
        vapid: { public_key: "" },
        accounts: {
            max_featured_tags: 0,
            max_pinned_statuses: 0,
            max_display_name_length: 50,
            max_note_length: 500,
            max_avatar_description_length: 1500,
            max_header_description_length: 1500,
            max_profile_fields: 4,
            profile_field_name_limit: 255,
            profile_field_value_limit: 255,
        },
        statuses: {
            max_characters: 500,
            max_media_attachments: 4,
            characters_reserved_per_url: 23,
        },
        media_attachments: {
            supported_mime_types: ["image/png"],
            description_limit: 1500,
            image_size_limit: 16_777_216,
            image_matrix_limit: 33_177_600,
            video_size_limit: 103_809_024,
            video_frame_rate_limit: 120,
            video_matrix_limit: 8_294_400,
        },
        polls: {
            max_options: 4,
            max_characters_per_option: 50,
            min_expiration: 300,
            max_expiration: 2_629_746,
        },
        translation: { enabled: false },
        timelines_access: {
            live_feeds: { local: "public", remote: "authenticated" },
            hashtag_feeds: { local: "public", remote: "public" },
            trending_link_feeds: { local: "public", remote: "disabled" },
        },
        limited_federation: false,
        permissions: { anonymous: ["read:note"] },
    },
    registrations: {
        enabled: false,
        approval_required: false,
        message: null,
        min_age: null,
        reason_required: false,
        url: null,
    },
    api_versions: { mastodon: 11 },
    contact: { email: "", account: null },
    rules: [{
        id: "1",
        text: "Be kind",
        hint: "",
        translations: { de: { text: "Sei nett", hint: "" } },
    }],
} satisfies Instance;

Deno.test("every field an instance describes itself with is required", () => {
    const { api_versions: _, ...withoutApiVersions } = instance;
    const { timelines_access: __, ...withoutAccess } = instance.configuration;
    const { description_limit: ___, ...withoutLimit } = instance.configuration.media_attachments;
    const { min_age: ____, ...withoutMinAge } = instance.registrations;

    assertEquals(Instance.parse(instance), instance);
    assertFalse(Instance.safeParse(withoutApiVersions).success);
    assertFalse(Instance.safeParse({ ...instance, contact: { account: null } }).success);
    assertFalse(
        Instance.safeParse({ ...instance, rules: [{ id: "1", text: "Be kind", hint: "" }] })
            .success,
    );
    assertFalse(Instance.safeParse({ ...instance, configuration: withoutAccess }).success);
    assertFalse(
        Instance.safeParse({
            ...instance,
            configuration: { ...instance.configuration, media_attachments: withoutLimit },
        }).success,
    );
    assertFalse(Instance.safeParse({ ...instance, registrations: withoutMinAge }).success);
});

Deno.test("an instance may still describe itself as before Mastodon 4.0", () => {
    const { description_limit: _, ...media } = instance.configuration.media_attachments;
    const v1 = {
        uri: "social.example",
        title: "Example Social",
        short_description: "A place to talk.",
        description: "<p>A place to talk.</p>",
        email: "",
        version: instance.version,
        urls: { streaming_api: "wss://social.example" },
        stats: { user_count: 1, status_count: 0, domain_count: 0 },
        thumbnail: null,
        languages: [],
        registrations: false,
        approval_required: false,
        invites_enabled: false,
        configuration: {
            accounts: { max_featured_tags: 0 },
            statuses: instance.configuration.statuses,
            media_attachments: media,
            polls: instance.configuration.polls,
        },
        contact_account: null,
        rules: instance.rules,
    } satisfies V1Instance;

    assertEquals(V1Instance.parse(v1), v1);
    assertFalse(V1Instance.safeParse({ ...v1, thumbnail: undefined }).success);
    assertFalse(V1Instance.safeParse({ ...v1, stats: { user_count: 1, status_count: 0 } }).success);
});

Deno.test("policies have a date and HTML", () => {
    for (const updated_at of ["2022-11-03T04:09:07Z", "2022-10-07T00:00:00+00:00"]) {
        const description = { updated_at, content: "<p>Hi</p>" };
        assertEquals(ExtendedDescription.parse(description), description);
    }

    assertFalse(ExtendedDescription.safeParse({ updated_at: "2022-10-07", content: "" }).success);

    const terms = {
        effective_date: "2025-04-15",
        effective: true,
        content: "<p>Be kind</p>",
        succeeded_by: null,
    };
    assertEquals(TermsOfService.parse(terms), terms);
    assertEquals(
        TermsOfService.parse({ ...terms, succeeded_by: "2026-01-01" }).succeeded_by,
        "2026-01-01",
    );
    assertFalse(
        TermsOfService.safeParse({ ...terms, effective_date: "2025-04-15T00:00:00Z" }).success,
    );
    assertFalse(TermsOfService.safeParse({ ...terms, succeeded_by: undefined }).success);
});
