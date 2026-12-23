import { assertEquals, assertFalse } from "@std/assert";
import { Context, Status, StatusSource } from "./status.ts";
import { Poll } from "./poll.ts";
import { account } from "./testing.ts";

/** A status as Verso sends it to nobody in particular. */
const status = {
    id: "1",
    uri: "https://social.example/.versia/v0.7/entities/Note/1",
    created_at: "2026-01-31T12:00:00.000Z",
    account,
    content: '<p>Hi <a href="https://social.example/@bob">@bob</a> #verso</p>',
    visibility: "public",
    sensitive: false,
    spoiler_text: "",
    media_attachments: [{
        id: "2",
        type: "image",
        url: "https://cdn.example/cat.png",
        preview_url: null,
        remote_url: "https://cdn.example/cat.png",
        meta: { original: { width: 640, height: 480 } },
        description: "A cat",
        blurhash: null,
    }],
    mentions: [{
        id: "3",
        username: "bob",
        url: "https://social.example/@bob",
        acct: "bob",
    }],
    tags: [{ name: "verso", url: "https://social.example/tags/verso" }],
    emojis: [],
    reactions: [],
    reblogs_count: 0,
    favourites_count: 0,
    replies_count: 0,
    quotes_count: 0,
    url: "https://social.example/.versia/v0.7/entities/Note/1",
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
} satisfies Status;

Deno.test("a share holds the status it shares", () => {
    const share = { ...status, id: "4", content: "", reblog: status };

    assertEquals(Status.parse(share), share);
    assertFalse(Status.safeParse({ ...status, reblog: { id: "1" } }).success);
});

Deno.test("a quote holds the status it quotes, or inside a quote, only its id", () => {
    const quoted = {
        ...status,
        quote: { state: "accepted", quoted_status_id: "5" },
    } satisfies Status;
    const quoting = {
        ...status,
        id: "6",
        quote: { state: "accepted", quoted_status: quoted },
    } satisfies Status;

    assertEquals(Status.parse(quoting), quoting);
    assertFalse(Status.safeParse({ ...status, quote: { state: "liked" } }).success);
});

Deno.test("a thread holds statuses on both sides", () => {
    const thread = { ancestors: [status], descendants: [{ ...status, id: "7" }] };

    assertEquals(Context.parse(thread), thread);
    assertFalse(Context.safeParse({ ancestors: [] }).success);
});

Deno.test("what every status has is required", () => {
    const keys = [
        "reblog",
        "poll",
        "card",
        "edited_at",
        "text",
        "media_attachments",
        "reactions",
        "quotes_count",
        "quote",
        "quote_approval",
    ];

    assertEquals(Status.parse(status), status);
    for (const key of keys) {
        const without: Record<string, unknown> = { ...status };
        delete without[key];
        assertFalse(Status.safeParse(without).success, key);
    }

    assertFalse(Status.safeParse({ ...status, poll: {} }).success);
});

Deno.test("a status's source says how it is written", () => {
    const source = { id: "1", text: "Hi", spoiler_text: "", content_type: "text/markdown" };
    const { content_type: _, ...withoutType } = source;

    assertEquals(StatusSource.parse(source), source);
    assertFalse(StatusSource.safeParse(withoutType).success);
});

Deno.test("a poll is read as Mastodon's documentation gives it", () => {
    const poll = {
        id: "34830",
        expires_at: "2019-12-05T04:05:08.302Z",
        expired: true,
        multiple: false,
        votes_count: 10,
        voters_count: null,
        voted: true,
        own_votes: [1],
        options: [{ title: "accept", votes_count: 6 }, { title: "deny", votes_count: 4 }],
        emojis: [],
    };

    assertEquals(Status.parse({ ...status, poll }).poll, poll);
    assertFalse(Poll.safeParse({ ...poll, own_votes: [-1] }).success);
});
