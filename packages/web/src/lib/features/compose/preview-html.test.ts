import { assertEquals } from "@std/assert";
import { previewHtml } from "./preview-html.ts";

const mention = (username: string) =>
    `<span class="h-card" translate="no"><a class="u-url mention">@<span>${username}</span></a></span>`;
const hashtag = (tag: string) => `<a class="mention hashtag" rel="tag">#<span>${tag}</span></a>`;
const link = (href: string, label = href) =>
    `<a href="${href}" rel="nofollow noopener noreferrer" target="_blank">${label}</a>`;

Deno.test("empty text renders as nothing", () => {
    assertEquals(previewHtml(""), "");
});

Deno.test("newlines break lines, and blank lines start paragraphs", () => {
    assertEquals(previewHtml("a\nb"), "<p>a<br>b</p>");
    assertEquals(previewHtml("a\\\nb"), "<p>a<br>b</p>");
    assertEquals(previewHtml("a\n\nb"), "<p>a</p><p>b</p>");
});

Deno.test("Markdown's formatting is rendered", () => {
    assertEquals(
        previewHtml("**a** *b* ~~c~~"),
        "<p><strong>a</strong> <em>b</em> <s>c</s></p>",
    );
    assertEquals(previewHtml("- a"), "<ul>\n<li>a</li>\n</ul>");
    assertEquals(previewHtml("> a"), "<blockquote>\n<p>a</p></blockquote>");
    assertEquals(previewHtml("# a"), "<h1>a</h1>");
});

Deno.test("nothing in code is linked", () => {
    assertEquals(
        previewHtml("```\n@a #b https://c.example\n```"),
        "<pre><code>@a #b https://c.example\n</code></pre>",
    );
    assertEquals(
        previewHtml("`@a #b https://c.example`"),
        "<p><code>@a #b https://c.example</code></p>",
    );
});

Deno.test("HTML is shown as written", () => {
    assertEquals(
        previewHtml("<script>x</script> & y"),
        "<p>&lt;script&gt;x&lt;/script&gt; &amp; y</p>",
    );
});

Deno.test("only web addresses are links", () => {
    assertEquals(previewHtml("[x](javascript:alert(1))"), "<p>[x](javascript:alert(1))</p>");
    assertEquals(previewHtml("a@b.example"), "<p>a@b.example</p>");
});

Deno.test("a link's label is left as it is", () => {
    assertEquals(
        previewHtml("[https://b.example @a #c](https://a.example)"),
        `<p>${link("https://a.example", "https://b.example @a #c")}</p>`,
    );
});

Deno.test("an address keeps its query and leaves out a full stop after it", () => {
    assertEquals(
        previewHtml("See https://a.example/p?q=1&r=#s."),
        `<p>See ${link("https://a.example/p?q=1&amp;r=#s")}.</p>`,
    );
});

Deno.test("mentions read without their domain, and e-mail addresses aren't mentions", () => {
    assertEquals(
        previewHtml("@user hi @user@host.example a@b.example"),
        `<p>${mention("user")} hi ${mention("user")} a@b.example</p>`,
    );
});

Deno.test("hashtags are marked up unless all digits", () => {
    assertEquals(
        previewHtml("#tag #123 #日本語"),
        `<p>${hashtag("tag")} #123 ${hashtag("日本語")}</p>`,
    );
});

Deno.test("emoji of several code units don't shift a mention", () => {
    assertEquals(previewHtml("👩‍👩‍👧 @a 🎉"), `<p>👩‍👩‍👧 ${mention("a")} 🎉</p>`);
});

Deno.test("an address keeps the Markdown characters in it", () => {
    for (const address of ["https://a.example/__init__", "https://a.example/~~x~~_y_"]) {
        assertEquals(previewHtml(address), `<p>${link(address)}</p>`);
    }
});

Deno.test("tables are rendered, with the mentions in them", () => {
    const html = previewHtml("|a|\n|-|\n|@b|");

    assertEquals(html.includes("<th>a</th>"), true);
    assertEquals(html.includes(`<td>${mention("b")}</td>`), true);
});
