import { assertEquals } from "@std/assert";
import { mediaAttachment, notificationGroup, status } from "../../api/testing.ts";
import type { NotificationGroup, Status } from "../../api/mod.ts";
import { account } from "../../../../../client-api/testing.ts";
import { type RowText, rowText } from "./row-text.ts";

const VIEWER = "1";
const OTHER = { ...account, id: "2" };

const text = (
    fields: Partial<NotificationGroup>,
    post?: Status,
    parent?: Status,
): RowText =>
    rowText({
        group: notificationGroup({ sample_account_ids: [OTHER.id], ...fields }),
        status: post,
        parent,
        viewerId: VIEWER,
    });

const mention = (username: string): string =>
    `<span class="h-card"><a href="https://a.example/@${username}" class="u-url mention">@<span>${username}</span></a></span>`;

/** The row's line as it reads, without what is hidden before it. */
const line = ({ action, words, direct }: RowText): string => {
    if (words === undefined) return action;

    const theirs = direct ? words.text : `“${words.text}”`;

    return action === "" ? theirs : `${action} ${theirs}`;
};

Deno.test("paragraphs, line breaks, code blocks and entities read as one line of text", () => {
    const post = status({
        content:
            "<p>Fish &amp; chips</p><p>on<br>Friday &#x1F41F;</p>\n<pre><code>a &lt; b\n</code></pre>",
    });

    const row = text({ type: "mention" }, post);

    assertEquals(line(row), "Fish & chips on Friday 🐟 a < b");
});

Deno.test("a long excerpt is cut without splitting an emoji", () => {
    const family = "👩‍👩‍👧";
    const post = status({ content: `<p>${"a".repeat(199)}${family}b</p>` });

    const row = text({ type: "favourite" }, post);

    assertEquals(line(row), `Liked “${"a".repeat(199)}${family}…”`);
});

Deno.test("text behind a content warning is in neither line", () => {
    const hidden = status({
        content: `<p>${mention("nour")} the secret</p>`,
        spoiler_text: "Spoilers",
    });
    const reply = status({ ...hidden, in_reply_to_account_id: VIEWER });
    const quoting = status({ quote: { state: "accepted", quoted_status: hidden } });

    const replied = text({ type: "mention" }, reply, hidden);
    const quoted = text({ type: "quote" }, quoting);
    const liked = text({ type: "favourite" }, hidden);

    assertEquals([line(replied), replied.about?.text], ["Spoilers", "Spoilers"]);
    assertEquals(quoted.about?.text, "Spoilers");
    assertEquals(line(liked), "Liked “Spoilers”");
});

Deno.test("a content warning is marked wherever its words stand", () => {
    const emojis = [{
        shortcode: "blob",
        url: "https://a.example/blob.png",
        static_url: "https://a.example/blob.png",
        visible_in_picker: true,
        category: null,
    }];
    const warned = status({ spoiler_text: "Food :blob:", emojis });
    const reply = status({ ...warned, in_reply_to_account_id: VIEWER });

    const direct = text({ type: "mention" }, reply, warned);
    const quoted = text({ type: "favourite" }, warned);

    assertEquals([direct.words?.warning, direct.about?.warning], [true, true]);
    assertEquals([quoted.words?.warning, quoted.words?.emojis], [true, emojis]);
});

Deno.test("text and media names are not marked as warnings", () => {
    const pictured = status({ content: "", media_attachments: [mediaAttachment()] });
    const written = status({ content: "<p>Hi</p>", spoiler_text: "  " });

    const media = text({ type: "favourite" }, pictured);
    const plain = text({ type: "favourite" }, written);

    assertEquals([media.words?.warning, plain.words?.warning], [false, false]);
});

Deno.test("a post of only media is named by it, in our language", () => {
    const post = status({ content: "", language: "de", media_attachments: [mediaAttachment()] });

    const posted = text({ type: "status" }, post);

    assertEquals(line(text({ type: "favourite" }, post)), "Liked “Image”");
    assertEquals([posted.words?.text, posted.words?.language], ["Image", null]);
});

Deno.test("quoted words keep their post's language and emojis apart from ours", () => {
    const emojis = [{
        shortcode: "blob",
        url: "https://a.example/blob.png",
        static_url: "https://a.example/blob.png",
        visible_in_picker: true,
        category: null,
    }];
    const parent = status({ content: "<p>Meins</p>", language: "de", emojis });
    const reply = status({
        content: "<p>שלום</p>",
        language: "he",
        in_reply_to_account_id: VIEWER,
    });

    const row = text({ type: "mention" }, reply, parent);

    assertEquals(row.action, "");
    assertEquals(row.words, { text: "שלום", language: "he", emojis: [], warning: false });
    assertEquals(row.about, { text: "Meins", language: "de", emojis, warning: false });
});

Deno.test("a boost is read and pictured by the post it boosts", () => {
    const picture = mediaAttachment();
    const boost = status({
        content: "",
        reblog: status({ content: "<p>Boosted words</p>", media_attachments: [picture] }),
    });

    const row = text({ type: "status" }, boost);

    assertEquals([line(row), row.picture], ["Boosted words", picture]);
});

Deno.test("sensitive or warned media gives no picture", () => {
    const media_attachments = [mediaAttachment()];
    const pictureOf = (post: Status) => text({ type: "favourite" }, post).picture;

    assertEquals(pictureOf(status({ media_attachments, sensitive: true })), undefined);
    assertEquals(pictureOf(status({ media_attachments, spoiler_text: "Gore" })), undefined);
});

Deno.test("mentions a post opens with are left out, and later ones stay", () => {
    const post = status({
        content: `<p>${mention("nour")} ${mention("ada")} ask ${mention("bo")} too</p>`,
    });

    assertEquals(line(text({ type: "mention" }, post)), "ask @bo too");
});

Deno.test("excerpts leave out the mentions a post opens with too", () => {
    const post = status({ content: `<p>${mention("nour")} mine</p>` });
    const reply = status({ in_reply_to_account_id: VIEWER });

    assertEquals(line(text({ type: "favourite" }, post)), "Liked “mine”");
    assertEquals(text({ type: "mention" }, reply, post).about?.text, "mine");
});

Deno.test("a post of only mentions keeps them", () => {
    const post = status({ content: `<p>${mention("nour")} ${mention("ada")}</p>` });

    const pictured = status({ content: post.content, media_attachments: [mediaAttachment()] });

    assertEquals(line(text({ type: "mention" }, post)), "@nour @ada");
    assertEquals(line(text({ type: "mention" }, pictured)), "Image");
});

Deno.test("a mention whose status is unknown says what happened, not what was said", () => {
    const row = text({ type: "mention" });

    assertEquals([row.action, row.words, row.prefix], ["Mentioned you", undefined, undefined]);
});

Deno.test("only a reply to the viewer is about the post it replies to", () => {
    const parent = status({ content: "<p>Mine</p>" });

    const reply = text({ type: "mention" }, status({ in_reply_to_account_id: VIEWER }), parent);
    const other = text({ type: "mention" }, status({ in_reply_to_account_id: "7" }), parent);
    const posted = text({ type: "status" }, status({ in_reply_to_account_id: VIEWER }), parent);

    assertEquals([reply.prefix, reply.about?.text], ["Replied to you:", "Mine"]);
    assertEquals([other.prefix, other.about], ["Mentioned you:", undefined]);
    assertEquals(posted.about, undefined);
});

Deno.test("a quote is about the quoted post only when it can be shown", () => {
    const quoted = status({ content: "<p>Mine</p>" });
    const about = (quote: Status["quote"]): string | undefined =>
        text({ type: "quote" }, status({ quote })).about?.text;

    assertEquals(about({ state: "accepted", quoted_status: quoted }), "Mine");
    assertEquals(about({ state: "muted_account", quoted_status: quoted }), undefined);
    assertEquals(about({ state: "accepted", quoted_status_id: quoted.id }), undefined);
    assertEquals(about(null), undefined);
});

Deno.test("an edit of a quoted post shows that post, not the viewer's own", () => {
    const picture = mediaAttachment();
    const edited = status({ content: "<p>Theirs</p>", media_attachments: [picture] });
    const post = status({
        content: "<p>Mine</p>",
        quote: { state: "accepted", quoted_status: edited },
    });
    const hidden = status({ quote: { state: "muted_account", quoted_status: edited } });

    const shown = text({ type: "quoted_update" }, post);
    const muted = text({ type: "quoted_update" }, hidden);

    assertEquals([line(shown), shown.picture], ["Edited a post you quoted: “Theirs”", picture]);
    assertEquals([line(muted), muted.picture], ["Edited a post you quoted", undefined]);
});

Deno.test("an ended poll says so in the name's place, over the poll's post", () => {
    const row = text({ type: "poll" }, status({ content: "<p>Tea?</p>" }));

    assertEquals([row.message !== undefined, row.lead, line(row)], [true, undefined, "“Tea?”"]);
});

Deno.test("a group nobody can be named for names nobody and counts no others", () => {
    const post = status({ content: "<p>Hi</p>" });

    const row = text({ type: "favourite", sample_account_ids: [], notifications_count: 3 }, post);

    assertEquals([row.lead, row.others, row.message, line(row)], [
        undefined,
        0,
        undefined,
        "Liked “Hi”",
    ]);
});

Deno.test("a reaction shows its emoji only when one account reacted", () => {
    const emojis = [{ emoji: ":blobcat@a.example:", emoji_url: "https://a.example/blobcat.png" }];

    const one = text({ type: "reaction", emojis });
    const several = text({ type: "reaction", emojis, sample_account_ids: ["2", "3", "4"] });

    assertEquals(line(one), "Reacted :blobcat@a.example: to your post");
    assertEquals(one.actionEmojis?.map(({ shortcode }) => shortcode), ["blobcat@a.example"]);
    assertEquals([line(several), several.actionEmojis], ["Reacted to your post", undefined]);
    assertEquals(several.others, 2);
});
