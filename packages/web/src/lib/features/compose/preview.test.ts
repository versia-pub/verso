import { assertEquals } from "@std/assert";
import { account } from "../../../../../client-api/testing.ts";
import { status } from "../../api/testing.ts";
import type { ComposerTarget } from "./target.ts";
import { type Draft, emptyDraft } from "./drafts.ts";
import type { Emoji } from "../emoji/emoji-catalog.ts";
import { previewStatus } from "./preview.ts";

const emoji = (shortcode: string, url?: string): Emoji => ({
    shortcode,
    label: shortcode,
    text: `:${shortcode}:`,
    url,
});

const preview = (
    fields: Partial<Draft> = {},
    target: ComposerTarget = {},
    emojis: readonly Emoji[] = [],
) => previewStatus(
    { ...emptyDraft("public"), ...fields },
    { id: "u1", account, createdAt: "2027-01-01T00:00:00.000Z", emojis, target },
);

Deno.test("a preview is a new post of the account's, with a pending id", () => {
    const shown = preview({ text: "Hi" });

    assertEquals(shown.id, "pending:u1");
    assertEquals(shown.account, account);
    assertEquals(shown.created_at, "2027-01-01T00:00:00.000Z");
    assertEquals(shown.content, "<p>Hi</p>");
    assertEquals([shown.replies_count, shown.reblogs_count, shown.favourites_count], [0, 0, 0]);
    assertEquals([shown.reblog, shown.card, shown.poll, shown.quote], [null, null, null, null]);
});

Deno.test("only the emoji the text, warning or poll options use are kept", () => {
    const emojis = ["aa", "bb", "cc", "dd"].map((code) =>
        emoji(code, `https://e.example/${code}.png`)
    );

    const shown = preview(
        {
            text: ":aa:",
            spoiler: ":bb:",
            poll: { options: [":cc:", "No"], expiresIn: 300, multiple: false },
        },
        {},
        [...emojis, emoji("ee")],
    );

    assertEquals(shown.emojis.map(({ shortcode }) => shortcode), ["aa", "bb", "cc"]);
});

Deno.test("a shortcode in the warning alone finds its emoji", () => {
    const shown = preview({ spoiler: ":bb:" }, {}, [emoji("bb", "https://e.example/b.png")]);

    assertEquals(shown.emojis.map(({ static_url }) => static_url), ["https://e.example/b.png"]);
});

Deno.test("media keep their order, with blank descriptions as none", () => {
    const media = (id: string, description: string) => ({
        id,
        description,
        previewUrl: `https://m.example/${id}-small`,
        type: "image",
        url: `https://m.example/${id}`,
        accountId: "1",
        focus: { x: 1, y: -1 },
    });

    const shown = preview({ media: [media("b", " "), media("a", "A cat")] });

    assertEquals(
        shown.media_attachments.map((item) => [item.id, item.type, item.url, item.description]),
        [["b", "image", "https://m.example/b", null], [
            "a",
            "image",
            "https://m.example/a",
            "A cat",
        ]],
    );
    assertEquals(shown.media_attachments[0].preview_url, "https://m.example/b-small");
    assertEquals(shown.media_attachments[0].meta, { focus: { x: 1, y: -1 } });
});

Deno.test("a poll has its filled options, no votes and an end", () => {
    const { poll } = preview({
        poll: { options: ["Yes", " ", "No", ""], expiresIn: 3600, multiple: true },
    });

    assertEquals(poll?.options, [{ title: "Yes", votes_count: 0 }, {
        title: "No",
        votes_count: 0,
    }]);
    assertEquals(poll?.expires_at, "2027-01-01T01:00:00.000Z");
    assertEquals([poll?.multiple, poll?.voted, poll?.own_votes], [true, false, []]);
});

Deno.test("a reply names the post it answers", () => {
    const parent = status({ id: "5", account: { ...account, id: "2", acct: "bob" } });

    const shown = preview({ inReplyToId: "5" }, { replyTo: parent });

    assertEquals([shown.in_reply_to_id, shown.in_reply_to_account_id], ["5", "2"]);
    assertEquals(shown.mentions.map(({ id, acct }) => [id, acct]), [["2", "bob"]]);
});

Deno.test("a draft of only a quote shows it, no wider than what it quotes", () => {
    const quoted = status({ id: "7", visibility: "private" });

    const shown = preview({ quotedStatusId: "7" }, { quoteOf: quoted });

    assertEquals(shown.content, "");
    assertEquals(shown.quote, { state: "accepted", quoted_status: quoted });
    assertEquals(shown.visibility, "private");
});

Deno.test("a quote narrower than the post it quotes stays that narrow", () => {
    const quoted = status({ id: "7", visibility: "public" });

    const shown = preview({ quotedStatusId: "7", visibility: "private" }, { quoteOf: quoted });

    assertEquals(shown.visibility, "private");
});

Deno.test("a content warning makes a post sensitive", () => {
    const shown = preview({ spoiler: "Spoilers", language: "fr", visibility: "unlisted" });

    assertEquals(
        [shown.sensitive, shown.spoiler_text, shown.language, shown.visibility],
        [true, "Spoilers", "fr", "unlisted"],
    );
});

Deno.test("a reply to oneself mentions nobody", () => {
    const shown = preview({ inReplyToId: "5" }, { replyTo: status({ id: "5", account }) });

    assertEquals(shown.mentions, []);
});

Deno.test("a quote that couldn't be loaded still reads as a quote", () => {
    assertEquals(preview({ quotedStatusId: "7" }).quote, {
        state: "accepted",
        quoted_status: null,
    });
});

Deno.test("media without an address yet have none", () => {
    const media = [{
        id: "a",
        description: "",
        previewUrl: null,
        type: "image",
        url: "",
        accountId: "1",
        focus: null,
    }];

    assertEquals(preview({ media }).media_attachments[0].url, null);
});
