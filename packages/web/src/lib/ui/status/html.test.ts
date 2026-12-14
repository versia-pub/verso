import { assertEquals } from "@std/assert";
import { statusHtml } from "./html.ts";

const shown = (content: string): string => statusHtml({ content, emojis: [] });

Deno.test("a mention reads left to right, so it doesn't set the direction of the text", () => {
    assertEquals(
        shown(
            '<p><span class="h-card"><a href="https://a.example/@ada" class="u-url mention">' +
                '@<span>ada</span></a></span> مرحبا.<br>😀 <a class="mention" href="/@b">@b</a></p>',
        ),
        '<p><span class="h-card"><a dir="ltr" href="https://a.example/@ada" class="u-url mention">' +
            '@<span>ada</span></a></span> مرحبا.<br>😀 <a dir="ltr" class="mention" href="/@b">@b</a></p>',
    );
});

Deno.test("hashtags, other links and text that looks like a mention keep their own direction", () => {
    const html = '<p><a href="/tags/x" class="mention hashtag" rel="tag">#<span>مرحبا</span></a> ' +
        '<a href="https://a.example/mention">a</a> <a href="/c" class="mentions">c</a> ' +
        '<a href="/d" data-class="mention">d</a></p>\n' +
        '<pre><code>&lt;a class="mention"&gt;</code></pre>';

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
