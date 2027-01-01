import { assertEquals } from "@std/assert";
import { statusHtml } from "./html.ts";

const shown = (content: string): string => statusHtml({ content, emojis: [] });

Deno.test("a mention reads left to right, so it doesn't set the direction of the text", () => {
    assertEquals(
        shown(
            '<p><span class="h-card"><a href="https://a.example/@ada" class="u-url mention">' +
                '@<span>ada</span></a></span> مرحبا.<br>😀 <a class="mention" href="/@b">@b</a></p>',
        ),
        '<p><span class="h-card"><a dir="ltr" href="https://a.example/@ada" class="u-url mention mention--lead">' +
            '@<span>ada</span></a></span> مرحبا.<br>😀 <a dir="ltr" class="mention" href="/@b">@b</a></p>',
    );
});

Deno.test("hashtags, other links and text that looks like a mention keep their own direction", () => {
    const html = '<p><a href="/tags/x" class="mention hashtag" rel="tag">#<span>مرحبا</span></a> ' +
        '<a href="https://a.example/mention">a</a> <a href="/c" class="mentions">c</a> ' +
        '<a href="/d" data-class="mention">d</a></p>';

    assertEquals(shown(html), html);
});

Deno.test("a status's custom emojis are pictures", () => {
    const emoji = {
        shortcode: "blob",
        url: "https://a.example/blob.png",
        static_url: "https://a.example/blob.png",
        visible_in_picker: true,
        category: null,
    };

    assertEquals(
        statusHtml({ content: "<p>:blob:</p>", emojis: [emoji] }),
        '<p><img class="emoji" src="https://a.example/blob.png" alt=":blob:" title=":blob:"></p>',
    );
});

const lead = (content: string): string[] =>
    [...shown(content).matchAll(/<a [^>]*mention--lead[^>]*>@(?:<span>)?(\w+)/g)].map((m) =>
        m[1] ?? ""
    );

const mention = (name: string): string =>
    `<span class="h-card" translate="no"><a href="https://a.example/@${name}" class="u-url mention">` +
    `@<span>${name}</span></a></span>`;

Deno.test("the mentions before the first words are leading, and later ones are not", () => {
    assertEquals(lead(`<p>${mention("a")} ${mention("b")} hello ${mention("c")}</p>`), ["a", "b"]);
});

Deno.test("a post that opens with words has no leading mentions", () => {
    assertEquals(lead(`<p>hello ${mention("a")}</p>`), []);
});

Deno.test("a mention in a code block doesn't lead", () => {
    assertEquals(lead(`<pre>${mention("a")}</pre>`), []);
});

Deno.test("a post of only a mention leads with it", () => {
    assertEquals(lead(`<p>${mention("a")}</p>`), ["a"]);
});

Deno.test("a post that opens with an emoji, a hashtag or a link has no leading mentions", () => {
    const hashtag = '<a href="/tags/x" class="mention hashtag" rel="tag">#<span>x</span></a>';
    const link = '<a href="https://a.example/">a</a>';

    assertEquals(lead(`<p>😀 ${mention("a")}</p>`), []);
    assertEquals(lead(`<p>:blob: ${mention("a")}</p>`), []);
    assertEquals(lead(`<p>${hashtag} ${mention("a")}</p>`), []);
    assertEquals(lead(`<p>${link} ${mention("a")}</p>`), []);
});

Deno.test("only the first paragraph can lead", () => {
    assertEquals(lead(`<p>${mention("a")}</p><p>${mention("b")} hi</p>`), ["a"]);
    assertEquals(lead(`<p>hi</p><p>${mention("a")}</p>`), []);
});

Deno.test("a mention leads whatever the order of its attributes and classes", () => {
    const html = '<p><a class="mention u-url" rel="nofollow" href="/@a">@a</a> ' +
        '<a href="/@b" class="x mention y">@b</a> hi</p>';

    assertEquals(
        shown(html),
        '<p><a dir="ltr" class="mention u-url mention--lead" rel="nofollow" href="/@a">@a</a> ' +
            '<a dir="ltr" href="/@b" class="x mention y mention--lead">@b</a> hi</p>',
    );
});

Deno.test("a hashtag marked as a mention is not a leading mention and ends the lead", () => {
    const html = '<p><a href="/tags/x" class="mention hashtag">#x</a> ' +
        '<a class="mention" href="/@a">@a</a></p>';

    assertEquals(shown(html), html.replace('<a class="mention"', '<a dir="ltr" class="mention"'));
});

Deno.test("whitespace and line breaks between leading mentions do not end the lead", () => {
    assertEquals(lead(`<p>${mention("a")}\n  <br>${mention("b")}<br />\n${mention("c")} hi</p>`), [
        "a",
        "b",
        "c",
    ]);
});

Deno.test("a mention without a paragraph around it still leads", () => {
    assertEquals(lead(`${mention("a")} hi ${mention("b")}`), ["a"]);
});

Deno.test("text that is not a paragraph ends the lead", () => {
    assertEquals(lead(`<ul><li>${mention("a")}</li></ul>`), []);
    assertEquals(lead(`<pre><code>${mention("a")}</code></pre>`), []);
    assertEquals(lead(`<p>${mention("a")}</p>\n<ul><li>${mention("b")}</li></ul>`), ["a"]);
    assertEquals(lead(`<p>${mention("a")} <strong>hi</strong> ${mention("b")}</p>`), ["a"]);
});

Deno.test("right to left text after the mentions ends the lead", () => {
    assertEquals(lead(`<p>${mention("a")} مرحبا ${mention("b")}</p>`), ["a"]);
});

Deno.test("a code block is a named region in the tab order, and its escaped markup is no mention", () => {
    const code = '<code>&lt;a class="mention"&gt;</code></pre>';

    assertEquals(
        shown(`<p>hi</p><pre>${code}<pre class="x">${code}<p>a <prefix></p>`),
        `<p>hi</p><pre tabindex="0" role="region" aria-label="Code">${code}` +
            `<pre tabindex="0" role="region" aria-label="Code" class="x">${code}<p>a <prefix></p>`,
    );
});

Deno.test("a table is in the tab order and stays a table", () => {
    const rows = "<tbody><tr><td>a</td></tr></tbody></table>";

    assertEquals(shown(`<table>${rows}`), `<table tabindex="0">${rows}`);
});

Deno.test("a tag's name inside a quoted attribute doesn't end that attribute", () => {
    for (const name of ["pre", "table"]) {
        const link = `<a href="https://a.test" title="<${name} onclick=x">hi</a>`;

        assertEquals(shown(link), link);
    }
});

Deno.test("a `>` inside a quoted attribute doesn't end a mention's tag", () => {
    assertEquals(
        shown('<p><a title="a > b" class="mention" href="/@b">@b</a> hi</p>'),
        '<p><a dir="ltr" title="a > b" class="mention mention--lead" href="/@b">@b</a> hi</p>',
    );
});
