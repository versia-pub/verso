import denoConfig from "../../deno.json" with { type: "json" };
import { assertEquals } from "@std/assert";
import { tokenFor } from "../auth/testing.ts";
import { identiconBanner } from "../accounts/identicon.ts";
import { updateProfile } from "../accounts/profile.ts";
import { createLocalAccount, createRole, giveRole } from "../accounts/testing.ts";
import { createLocalEmoji } from "../emojis/testing.ts";
import { createTestApp } from "../testing/app.ts";
import { parseConfig } from "../config/config.ts";
import { createTestContext } from "../testing/context.ts";
import { postNote } from "../notes/testing.ts";
import { vapidPublicKey } from "../push/keys.ts";
import { blockDomain } from "../moderation/domain_blocks.ts";
import { weekStart } from "./activity.ts";
import { instanceStats } from "./render.ts";
import { instanceRoutes } from "./routes.ts";
import { createInstance } from "./testing.ts";
import { defaultSettings, type Settings, settingsOf } from "../config/settings.ts";

const open = async (settings: Partial<Settings> = {}) => {
    const test = await createTestContext({ settings });
    const app = createTestApp(test.ctx, instanceRoutes(test.ctx.settings));

    const get = async () => (await app.request("/api/v2/instance")).json();
    const fetch = async (path: string) => {
        const response = await app.request(path);
        return { status: response.status, body: await response.json() };
    };

    return { ...test, app, get, fetch };
};

/** Settings from a config file, after the minimal parts every config has. */
const configured = async (toml: string): Promise<Settings> => {
    const result = await parseConfig(
        `domain = "social.example"\ndatabase = { sqlite = "v.db" }\nmedia.storage.filesystem = "m"\n${toml}`,
    );
    if (!result.ok) throw new Error(result.error);

    return settingsOf(result.config);
};

Deno.test("an instance says who may see its timelines, with one setting for hashtags and links", async () => {
    await using test = await open(
        await configured(`
[timelines_access.live_feeds]
local = "authenticated"
remote = "disabled"

[timelines_access.topic_feeds]
remote = "authenticated"
`),
    );

    assertEquals((await test.get()).configuration.timelines_access, {
        live_feeds: { local: "authenticated", remote: "disabled" },
        hashtag_feeds: { local: "public", remote: "authenticated" },
        trending_link_feeds: { local: "public", remote: "authenticated" },
    });
});

Deno.test("an instance says what logged-out visitors may do, each once, in order", async () => {
    await using test = await open(
        await configured(`
[permissions]
anonymous = ["search", "read:note", "search"]
`),
    );

    assertEquals((await test.get()).configuration.permissions, {
        anonymous: ["read:note", "search"],
    });
});

Deno.test("an instance with no settings goes by its domain, and claims Mastodon 4.7", async () => {
    await using test = await open();

    assertEquals(await test.get(), {
        domain: "social.example",
        title: "social.example",
        version: `4.7.0 (compatible; Verso ${denoConfig.version})`,
        source_url: "https://github.com/versia-pub/verso",
        description: "",
        usage: { users: { active_month: 0 } },
        thumbnail: {
            url: "https://social.example/instance/thumbnail.png",
            description: "A pattern generated from the instance's domain name.",
        },
        icon: [],
        languages: [],
        configuration: {
            urls: { streaming: "wss://social.example" },
            vapid: { public_key: await vapidPublicKey(test.ctx) },
            accounts: {
                max_featured_tags: 10,
                max_pinned_statuses: 5,
                max_display_name_length: 60,
                max_note_length: 10_000,
                max_avatar_description_length: 4000,
                max_header_description_length: 4000,
                max_profile_fields: 16,
                profile_field_name_limit: 255,
                profile_field_value_limit: 255,
            },
            statuses: {
                max_characters: 10_000,
                max_media_attachments: 16,
                characters_reserved_per_url: 23,
            },
            media_attachments: {
                supported_mime_types: [
                    "image/jpeg",
                    "image/png",
                    "image/webp",
                    "image/gif",
                    "image/avif",
                    "image/heic",
                    "video/webm",
                    "video/mp4",
                    "video/quicktime",
                    "video/ogg",
                    "audio/wave",
                    "audio/wav",
                    "audio/x-wav",
                    "audio/x-pn-wave",
                    "audio/vnd.wave",
                    "audio/ogg",
                    "audio/vorbis",
                    "audio/mpeg",
                    "audio/mp3",
                    "audio/webm",
                    "audio/flac",
                    "audio/aac",
                    "audio/m4a",
                    "audio/x-m4a",
                    "audio/mp4",
                    "audio/3gpp",
                    "video/x-matroska",
                    "*/*",
                ],
                description_limit: 4000,
                image_size_limit: 16_777_216,
                image_matrix_limit: 8_294_400,
                video_size_limit: 103_809_024,
                video_frame_rate_limit: 120,
                video_matrix_limit: 8_294_400,
            },
            polls: {
                max_options: 20,
                max_characters_per_option: 60,
                min_expiration: 300,
                max_expiration: 2_629_746,
            },
            translation: { enabled: false },
            timelines_access: {
                live_feeds: { local: "public", remote: "public" },
                hashtag_feeds: { local: "public", remote: "public" },
                trending_link_feeds: { local: "public", remote: "public" },
            },
            limited_federation: false,
            permissions: {
                anonymous: [
                    "read:account",
                    "read:account_follows",
                    "read:note",
                    "read:note_likes",
                    "read:note_boosts",
                    "read:reaction",
                    "search",
                ],
            },
        },
        registrations: {
            enabled: false,
            approval_required: false,
            reason_required: false,
            min_age: null,
            message: "<p>This server isn’t taking new accounts.</p>",
            url: null,
        },
        api_versions: { mastodon: 11 },
        contact: { email: "", account: null },
        rules: [],
    });
});

Deno.test("an instance describes itself as configured", async () => {
    const settings = await configured(`
media.max_pixels = 1000000
media.max_upload_bytes = 2000000

[instance]
name = "Example Social"
description = "A place to talk."
contact = { email = "admin@social.example", account = "ALICE" }

[[instance.rules]]
id = "kind"
text = "Be kind"

[[instance.rules]]
id = "spam"
text = "No spam"
hint = "Ads included"
translations = { fr = { text = "Pas de spam", hint = "Pubs comprises" }, de = { text = "Kein Spam" } }

[limits]
fields = 4
status = 1000
attachments = 2
media_description = 500

[[auth.issuers]]
name = "Closed ID"
url = "https://closed.example"
client_id = "verso"
client_secret = "s"

[[auth.issuers]]
name = "Open & Free ID"
url = "https://open.example"
client_id = "verso"
client_secret = "s"
registration = "open"

[[auth.issuers]]
name = "Partner ID"
url = "https://partner.example"
client_id = "verso"
client_secret = "s"
registration = { claim = "groups", contains = "verso" }
`);
    await using test = await open(settings);
    await createLocalAccount(test.ctx, "alice");
    await createRole(test.ctx, "Admin", []);
    await test.ctx.db.updateTable("roles").set({ visible: true }).execute();
    await giveRole(test.ctx, "alice", "Admin");
    await createLocalEmoji(test.ctx, "blob");
    await updateProfile(test.ctx, "alice", { displayName: "Alice :blob:" });

    const instance = await test.get();

    assertEquals(instance.title, "Example Social");
    assertEquals(instance.description, "A place to talk.");
    assertEquals(instance.configuration.accounts.max_profile_fields, 4);
    assertEquals(instance.configuration.accounts.max_avatar_description_length, 500);
    assertEquals(instance.configuration.accounts.max_header_description_length, 500);
    assertEquals(instance.configuration.statuses.max_characters, 1000);
    assertEquals(instance.configuration.statuses.max_media_attachments, 2);
    assertEquals(instance.configuration.media_attachments.description_limit, 500);
    assertEquals(instance.configuration.media_attachments.image_size_limit, 2_000_000);
    assertEquals(instance.configuration.media_attachments.image_matrix_limit, 1_000_000);
    assertEquals(
        instance.registrations.message,
        "<p>New accounts are made by logging in with Open &amp; Free ID or Partner ID.</p>",
    );
    assertEquals(instance.contact.email, "admin@social.example");
    assertEquals(
        [
            instance.contact.account.username,
            instance.contact.account.roles,
            instance.contact.account.emojis.length,
        ],
        ["alice", [{ id: "Admin", name: "Admin", color: "" }], 1],
    );
    assertEquals(instance.rules, [
        { id: "kind", text: "Be kind", hint: "", translations: {} },
        {
            id: "spam",
            text: "No spam",
            hint: "Ads included",
            translations: {
                fr: { text: "Pas de spam", hint: "Pubs comprises" },
                de: { text: "Kein Spam", hint: "" },
            },
        },
    ]);
});

Deno.test("a contact account that doesn't exist is left out", async () => {
    await using test = await open(await configured('[instance]\ncontact = { account = "nobody" }'));

    assertEquals((await test.get()).contact, { email: "", account: null });
});

Deno.test("active users are local accounts that logged in within four weeks", async () => {
    await using test = await open();
    const day = 24 * 60 * 60 * 1000;
    for (const username of ["alice", "bob", "carol", "dave"]) {
        await createLocalAccount(test.ctx, username);
    }

    await tokenFor(test.ctx, "alice");
    await tokenFor(test.ctx, "bob");
    test.clock.advance(day);
    await tokenFor(test.ctx, "carol");
    await tokenFor(test.ctx, "carol");
    await tokenFor(test.ctx, null);
    test.clock.advance(27 * day);

    assertEquals((await instanceStats(test.ctx)).activeMonth, 3);

    test.clock.advance(1);

    assertEquals((await instanceStats(test.ctx)).activeMonth, 1);
});

Deno.test("the instance's stats are kept for five minutes", async () => {
    await using test = await open();
    assertEquals((await instanceStats(test.ctx)).statuses, 0);
    assertEquals((await test.get()).usage.users.active_month, 0);
    await createLocalAccount(test.ctx, "alice");
    await tokenFor(test.ctx, "alice");

    test.clock.advance(5 * 60_000 - 1);

    assertEquals((await test.get()).usage.users.active_month, 0);

    test.clock.advance(1);

    assertEquals((await test.get()).usage.users.active_month, 1);
});

Deno.test("the thumbnail is the domain's banner, which anyone may cache for a day", async () => {
    await using test = await open();

    const response = await test.app.request("/instance/thumbnail.png");

    assertEquals(response.status, 200);
    assertEquals(response.headers.get("content-type"), "image/png");
    assertEquals(response.headers.get("cache-control"), "public, max-age=86400");
    assertEquals(
        new Uint8Array(await response.arrayBuffer()),
        await identiconBanner("social.example"),
    );
});

Deno.test("a configured icon and picture are served, and described to clients", async () => {
    const directory = await Deno.makeTempDir();
    // A PNG's header, which is all that is read of it here.
    const icon = Uint8Array.fromBase64("iVBORw0KGgoAAAANSUhEUgAAAgAAAAIA");
    const picture = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0);
    await Deno.writeFile(`${directory}/icon`, icon);
    await Deno.writeFile(`${directory}/picture`, picture);
    const settings = await configured(
        `instance = { icon = "${directory}/icon", thumbnail = "${directory}/picture" }`,
    );
    // Both are held from startup, so the files may go.
    await Deno.remove(directory, { recursive: true });
    await using test = await open(settings);

    const v2 = await test.get();
    const v1 = (await test.fetch("/api/v1/instance")).body;

    assertEquals(v2.icon, [{ src: "https://social.example/instance/icon.png", size: "512x512" }]);
    assertEquals(v2.thumbnail, {
        url: "https://social.example/instance/picture",
        description: "",
    });
    assertEquals(v1.thumbnail, "https://social.example/instance/picture");
    for (
        const [path, type, bytes] of [
            ["/instance/icon.png", "image/png", icon],
            ["/instance/picture", "image/jpeg", picture],
        ] as const
    ) {
        const response = await test.app.request(path);

        assertEquals(response.status, 200, path);
        assertEquals(response.headers.get("content-type"), type);
        assertEquals(response.headers.get("cache-control"), "public, max-age=3600");
        assertEquals(new Uint8Array(await response.arrayBuffer()), bytes);
    }

    // Link previews made before the picture was set still name the pattern.
    const pattern = await test.app.request("/instance/thumbnail.png");
    await pattern.body?.cancel();
    assertEquals(pattern.status, 200);
});

Deno.test("without a configured icon or picture, there is nothing to serve", async () => {
    await using test = await open();

    for (const path of ["/instance/icon.png", "/instance/picture"]) {
        const response = await test.app.request(path);
        await response.body?.cancel();

        assertEquals(response.status, 404, path);
    }
});

Deno.test("older clients get the instance as Mastodon described it before 4.0", async () => {
    await using test = await open(
        await configured(`
[instance]
name = "Example Social"
description = "A place to talk.\\n\\nAnd <listen>."
contact = { email = "admin@social.example", account = "alice" }
rules = [{ id = "kind", text = "Be kind", hint = "Always" }]
`),
    );
    await createLocalAccount(test.ctx, "alice");
    await createLocalAccount(test.ctx, "bob");
    await test.ctx.db.insertInto("accounts")
        .values({
            id: "remote",
            username: "erin",
            instance_id: await createInstance(test.ctx, "b.example"),
            remote_id: "erin",
            created_at: test.ctx.clock.now(),
            // Remote instances' statuses aren't counted.
            statuses_count: 5,
        })
        .execute();
    for (const text of ["Hi", "Bye"]) {
        await postNote(test.ctx, "alice", { text, format: "text/plain", spoilerText: "" });
    }

    const v2 = await test.get();
    const { description_limit: _, ...media } = v2.configuration.media_attachments;

    const { body, status } = await test.fetch("/api/v1/instance");
    const asked = await test.app.request("/api/v1/instance");
    await asked.body?.cancel();
    assertEquals(asked.headers.get("deprecation"), "@1668384000");

    assertEquals(status, 200);
    assertEquals({ ...body, contact_account: body.contact_account?.username }, {
        uri: "social.example",
        title: "Example Social",
        short_description: "A place to talk.\n\nAnd <listen>.",
        description: "<p>A place to talk.</p><p>And &lt;listen&gt;.</p>",
        email: "admin@social.example",
        version: `4.7.0 (compatible; Verso ${denoConfig.version})`,
        urls: { streaming_api: "wss://social.example" },
        stats: { user_count: 2, status_count: 2, domain_count: 1 },
        thumbnail: "https://social.example/instance/thumbnail.png",
        languages: [],
        registrations: false,
        approval_required: false,
        invites_enabled: false,
        configuration: {
            accounts: { max_featured_tags: 10 },
            statuses: v2.configuration.statuses,
            // Mastodon's v1 instance doesn't say how long a description may be.
            media_attachments: media,
            polls: v2.configuration.polls,
        },
        contact_account: "alice",
        rules: [{ id: "kind", text: "Be kind", hint: "Always", translations: {} }],
    });

    assertEquals(await test.fetch("/api/v1/instance/rules"), { status: 200, body: v2.rules });
});

Deno.test("the about text and policies are HTML, dated as configured", async () => {
    await using test = await open(
        await configured(`
[instance]
extended_description = { text = "About us.\\n\\nMore & more.", updated = 2026-01-02 }
privacy_policy = { text = "We keep little.", updated = 2026-01-03T04:05:06Z }
terms_of_service = { text = "Be kind.", updated = 2026-01-04 }
`),
    );

    assertEquals(await test.fetch("/api/v1/instance/extended_description"), {
        status: 200,
        body: {
            updated_at: "2026-01-02T00:00:00.000Z",
            content: "<p>About us.</p><p>More &amp; more.</p>",
        },
    });
    assertEquals(await test.fetch("/api/v1/instance/privacy_policy"), {
        status: 200,
        body: { updated_at: "2026-01-03T04:05:06.000Z", content: "<p>We keep little.</p>" },
    });

    const terms = (effective: boolean) => ({
        status: 200,
        body: {
            effective_date: "2026-01-04",
            effective,
            content: "<p>Be kind.</p>",
            succeeded_by: null,
        },
    });
    // The clock starts at 2026-01-01, so this is the moment before the terms come into force.
    test.clock.advance(3 * 24 * 60 * 60 * 1000 - 1);

    assertEquals(await test.fetch("/api/v1/instance/terms_of_service"), terms(false));

    test.clock.advance(1);

    assertEquals(await test.fetch("/api/v1/instance/terms_of_service"), terms(true));
    assertEquals(await test.fetch("/api/v1/instance/terms_of_service/2026-01-04"), terms(true));
    assertEquals((await test.fetch("/api/v1/instance/terms_of_service/2026-01-03")).status, 404);
});

Deno.test("texts that aren't configured aren't found", async () => {
    await using test = await open();

    for (
        const path of [
            "extended_description",
            "privacy_policy",
            "terms_of_service",
            "terms_of_service/2026-01-04",
        ]
    ) {
        assertEquals(await test.fetch(`/api/v1/instance/${path}`), {
            status: 404,
            body: { error: "Record not found" },
        });
    }
});

Deno.test("peers are the instances Verso knows of, without blocked ones", async () => {
    await using test = await open();
    for (const domain of ["b.example", "a.example", "spam.example"]) {
        await createInstance(test.ctx, domain);
    }
    await blockDomain(test.ctx, "spam.example");

    const { status, body } = await test.fetch("/api/v1/instance/peers");

    assertEquals(status, 200);
    assertEquals(body, ["a.example", "b.example"]);
});

Deno.test("a week runs from midnight UTC on Monday", () => {
    // A Sunday evening, and a Monday just after midnight.
    assertEquals(weekStart(new Date("2026-01-04T23:00:00Z")), new Date("2025-12-29T00:00:00Z"));
    assertEquals(weekStart(new Date("2026-01-05T00:01:00Z")), new Date("2026-01-05T00:00:00Z"));
});

Deno.test("activity counts each week's statuses, logins and new accounts", async () => {
    await using test = await open();
    const post = (text: string) =>
        postNote(test.ctx, "alice", { text, format: "text/plain", spoilerText: "" });

    await createLocalAccount(test.ctx, "alice");
    await tokenFor(test.ctx, "alice");
    await post("Last week");
    test.clock.advance(7 * 24 * 60 * 60 * 1000);
    await createLocalAccount(test.ctx, "bob");
    await post("This week");
    await post("And again");

    const { status, body } = await test.fetch("/api/v1/instance/activity");

    // The clock starts on Thursday 1 January 2026, in the week from Monday 29 December.
    assertEquals(status, 200);
    assertEquals(body.length, 12);
    assertEquals(body.slice(0, 3), [
        { week: "1767571200", statuses: "2", logins: "0", registrations: "1" },
        { week: "1766966400", statuses: "1", logins: "1", registrations: "1" },
        { week: "1766361600", statuses: "0", logins: "0", registrations: "0" },
    ]);
});

Deno.test("peers and activity can be turned off", async () => {
    await using test = await open({
        instance: { ...defaultSettings.instance, show_peers: false, show_activity: false },
    });

    assertEquals((await test.fetch("/api/v1/instance/peers")).status, 404);
    assertEquals((await test.fetch("/api/v1/instance/activity")).status, 404);
});

Deno.test("languages are every ISO 639-1 language, named in English", async () => {
    await using test = await open();

    const { status, body } = await test.fetch("/api/v1/instance/languages");

    assertEquals(status, 200);
    assertEquals(body.length, 183);
    assertEquals(body.find((language: { code: string }) => language.code === "en"), {
        code: "en",
        name: "English",
    });
});
