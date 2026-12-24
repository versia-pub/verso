import { assertEquals, assertMatch, assertNotEquals } from "@std/assert";
import markdownIt from "markdown-it";
import { mediaAttachment, status } from "../../api/testing.ts";
import type { Poll, Status, StatusSource } from "../../api/mod.ts";
import { normaliseMarkdown } from "./editor/markdown.ts";
import { serverHtml } from "./editor/testing.ts";
import { composeLimits } from "./limits.ts";
import { editDraft, redraft, sourceMarkdown } from "./post-draft.ts";

// The server's plain text renderer, as `app/kernel/markup.ts` sets it up.
const serverPlain = markdownIt("zero", { breaks: true, linkify: true })
    .enable(["newline", "linkify"]);
serverPlain.validateLink = (url) => /^https?:\/\//i.test(url);

const limits = composeLimits(undefined);

const source = (fields: Partial<StatusSource> = {}): StatusSource => ({
    id: "10",
    text: "Hello",
    spoiler_text: "",
    content_type: "text/markdown",
    ...fields,
});

const poll = (fields: Partial<Poll> = {}): Poll => ({
    id: "p1",
    expires_at: "2026-02-02T00:00:00.000Z",
    expired: false,
    multiple: true,
    votes_count: 3,
    voters_count: 2,
    options: [{ title: "Tea", votes_count: 2 }, { title: "Coffee", votes_count: 1 }],
    emojis: [],
    ...fields,
});

const plain = (text: string): string =>
    sourceMarkdown(source({ text, content_type: "text/plain" })).text;

/** Asserts that the Markdown of plain `text` reads as it did, and the editor leaves it alone. */
const readsTheSame = (...texts: string[]): void => {
    for (const text of texts) {
        const markdown = plain(text);
        const label = `${JSON.stringify(text)} became ${JSON.stringify(markdown)}`;

        assertEquals(serverHtml(markdown), serverPlain.render(text), label);
        assertEquals(normaliseMarkdown(markdown), markdown, label);
    }
};

Deno.test("plain line breaks and paragraphs read the same as Markdown", () => {
    readsTheSame(
        "one\ntwo",
        "one\n\ntwo",
        "one\n\n\n \t\ntwo\nthree\n\n",
        "\r\none\r\ntwo\rthree",
    );

    assertEquals(plain("one\ntwo\n\n\nthree"), "one\ntwo\n\nthree");
});

Deno.test("spaces around plain lines are dropped, as the server drops them", () => {
    readsTheSame(
        "    four spaces",
        "\ttab\t",
        "a\n     indented\n\tmore   \nend  ",
        "  \n  # not a heading",
        "\u00a0kept\u00a0\n\ntext",
    );
});

Deno.test("plain text with Markdown characters stays as written", () => {
    readsTheSame(
        "*not italic* and **not bold**",
        "_not italic_ and __not bold__",
        "# not a heading\n## nor this",
        "1. not a list\n2) nor this",
        "- not a list\n+ nor this\n* nor this",
        "> not a quote",
        "`not code`\n```\nnot a block\n```\n~~~",
        "~~not struck~~",
        "Title\n===\nmore\n---",
        "***\n___",
        "| a | b |\n|---|---|\n| 1 | 2 |",
        "a |\n:-",
        "a|\n-:",
        "|a\n:-:",
        "[text](https://a.example) and ![image](x.png)",
        "[ref]: https://a.example",
        "<b>no tags</b> <https://a.example>",
        "&amp; &copy; &#123;",
        "back\\slash\\\nat the end\\",
        "__init__@a.example and first_last@a.example",
        "ftp://a.example/*b* and //a.example/_x_",
    );
});

Deno.test("addresses, mentions, hashtags and emojis are left untouched", () => {
    const text = "https://a.example/a_b_c?d=*e* @user_name@a-b.example #tag_one :blob_cat:";

    assertEquals(plain(text), text);
    readsTheSame(text, "see www.a.example/_x_ and (https://a.example/(y))");
});

Deno.test("emojis and right-to-left text come through whole", () => {
    const text = "👨‍👩‍👧 é 😀\nשלום *עולם*\n\nمرحبا";

    readsTheSame(text);
    assertEquals(plain("👨‍👩‍👧 שלום"), "👨‍👩‍👧 שלום");
});

Deno.test("a backslash before a final no-break space stays text", () => {
    assertEquals(plain("a\\\u00a0"), "a\\\\");
});

Deno.test("empty and blank plain text become an empty draft", () => {
    for (const text of ["", "   ", "\n\n", " \t\n "]) {
        assertEquals(plain(text), "");
    }
});

Deno.test("plain text is edited in the rich editor", () => {
    const converted = sourceMarkdown(source({ text: "# a", content_type: "text/plain" }));

    assertEquals(converted, { text: "\\# a", markdownMode: false });
});

Deno.test("Markdown the rich editor keeps is kept exactly, outside Markdown mode", () => {
    for (const text of ["", "**a**\n\n- b\n- c", "\n\none\ntwo\n\n", "a_b @c@d.example #e"]) {
        assertEquals(sourceMarkdown(source({ text })), { text, markdownMode: false });
    }
});

Deno.test("Markdown the rich editor would rewrite is kept exactly, in Markdown mode", () => {
    for (const text of ["| a | b |\n|---|---|\n| 1 | 2 |", "Title\n===", "__a__", "* a"]) {
        assertEquals(sourceMarkdown(source({ text })), { text, markdownMode: true });
    }
});

Deno.test("an edit draft holds what the status says", () => {
    const published = status({
        visibility: "unlisted",
        sensitive: true,
        language: "en",
        in_reply_to_id: "9",
        edited_at: "2026-02-03T00:00:00.000Z",
        poll: poll(),
        media_attachments: [
            mediaAttachment({ id: "m2", description: "Two", meta: { focus: { x: 0.5, y: -1 } } }),
            mediaAttachment(),
        ],
    });

    const draft = editDraft(published, source({ text: "**Hi**" }), "1");

    assertEquals(draft, {
        id: "edit-10",
        updatedAt: "",
        text: "**Hi**",
        markdownMode: false,
        spoiler: "",
        sensitive: true,
        visibility: "unlisted",
        language: "en",
        inReplyToId: "9",
        quotedStatusId: null,
        media: [
            {
                id: "m2",
                description: "Two",
                previewUrl: "https://social.example/media/m1-small.png",
                type: "image",
                url: "https://social.example/media/m1.png",
                accountId: "1",
                focus: { x: 0.5, y: -1 },
            },
            {
                id: "m1",
                description: "",
                previewUrl: "https://social.example/media/m1-small.png",
                type: "image",
                url: "https://social.example/media/m1.png",
                accountId: "1",
                focus: null,
            },
        ],
        poll: null,
        scheduledAt: null,
        editing: { id: "10", base: "2026-02-03T00:00:00.000Z" },
    });
});

Deno.test("a status never edited has no base", () => {
    assertEquals(editDraft(status(), source(), "1").editing, { id: "10", base: null });
});

Deno.test("a content warning leaves the sensitive mark off, as it makes the post sensitive", () => {
    const published = status({ sensitive: true, spoiler_text: "Food" });
    const written = source({ spoiler_text: "Food" });

    const drafts = [
        editDraft(published, written, "1"),
        redraft(published, written, "1", limits),
    ];

    for (const draft of drafts) {
        assertEquals([draft.spoiler, draft.sensitive], ["Food", false]);
    }
});

Deno.test("a draft keeps the quoted status, in either form a quote comes in", () => {
    const quotes: [Status["quote"], string | null][] = [
        [null, null],
        [{ state: "accepted", quoted_status: status({ id: "7" }) }, "7"],
        [{ state: "deleted", quoted_status: null }, null],
        [{ state: "accepted", quoted_status_id: "8" }, "8"],
        [{ state: "pending", quoted_status_id: null }, null],
    ];

    for (const [quote, id] of quotes) {
        assertEquals(editDraft(status({ quote }), source(), "1").quotedStatusId, id);
        assertEquals(redraft(status({ quote }), source(), "1", limits).quotedStatusId, id);
    }
});

Deno.test("a redraft is a new post of its own", () => {
    const published = status({ in_reply_to_id: "9" });

    const first = redraft(published, source(), "1", limits);
    const second = redraft(published, source(), "1", limits);

    assertMatch(first.id, /^[0-9a-f-]{36}$/);
    assertNotEquals(first.id, second.id);
    assertEquals([first.editing, first.poll, first.inReplyToId], [null, null, "9"]);
});

Deno.test("a redraft asks the poll again, without its votes", () => {
    const draft = redraft(status({ poll: poll() }), source(), "1", limits);

    assertEquals(draft.poll, { options: ["Tea", "Coffee"], multiple: true, expiresIn: 86_400 });
});

Deno.test("a redrafted poll is open for as long, to the minute and within the limits", () => {
    const bounded = { ...limits, pollMinExpiry: 300, pollMaxExpiry: 604_800 };
    const durations: [string, number][] = [
        ["2026-02-01T01:00:00.000Z", 3_600],
        ["2026-02-01T00:59:59.600Z", 3_600],
        ["2026-02-01T00:10:29.000Z", 600],
        ["2026-02-01T00:10:30.000Z", 660],
        ["2026-02-01T00:01:00.000Z", 300],
        ["2026-03-01T00:00:00.000Z", 604_800],
    ];

    for (const [expires_at, expiresIn] of durations) {
        const draft = redraft(status({ poll: poll({ expires_at }) }), source(), "1", bounded);

        assertEquals(draft.poll?.expiresIn, expiresIn, expires_at);
    }
});

Deno.test("a redrafted poll that never ends gets the default duration", () => {
    const published = status({ poll: poll({ expires_at: null }) });
    const short = { ...limits, pollMaxExpiry: 3_600 };

    assertEquals(redraft(published, source(), "1", limits).poll?.expiresIn, 86_400);
    assertEquals(redraft(published, source(), "1", short).poll?.expiresIn, 3_600);
});
