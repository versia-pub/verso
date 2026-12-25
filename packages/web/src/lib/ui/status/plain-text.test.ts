import { assertEquals } from "@std/assert";
import { clip, plainText, quoted, textWithLines } from "./plain-text.ts";

Deno.test("clip leaves short text and cuts long text without splitting an emoji", () => {
    const flag = "🏳️‍🌈";

    assertEquals(clip("short", 10), "short");
    assertEquals(clip("abc", 3), "abc");
    assertEquals(clip("abcdef", 3), "abc…");
    assertEquals(clip(`${flag}${flag}${flag}`, 2), `${flag}${flag}…`);
    assertEquals(clip("ab \ncd", 3), "ab…");
    assertEquals(clip("", 3), "");
});

Deno.test("quoted text is isolated from the direction of the text around it", () => {
    assertEquals(quoted("שלום"), "“\u2068שלום\u2069”");
});

Deno.test("tags go, and paragraphs and breaks become spaces", () => {
    assertEquals(
        plainText('<p>Hi <a href="https://a.b/?x=">there</a></p><p>you<br>all</p>'),
        "Hi there you all",
    );
    assertEquals(plainText("a \n\t b"), "a b");
});

Deno.test("entities are decoded once, and unknown ones stay", () => {
    assertEquals(
        plainText("<p>a &amp;lt; &lt;b&gt; &#128075; &#x1F44B; &bogus; &#99999999;</p>"),
        "a &lt; <b> 👋 👋 &bogus; &#99999999;",
    );
    assertEquals(plainText("a&nbsp;b &AMP;"), "a b &");
});

Deno.test("an attribute holding a > does not end its tag early", () => {
    assertEquals(plainText('<a title="a>b">x</a>'), "x");
});

Deno.test("NUL and lone surrogates stay as written", () => {
    assertEquals(
        plainText("a&#0;b &#xD800; &#57343; &#xDFFF;"),
        "a&#0;b &#xD800; &#57343; &#xDFFF;",
    );
    assertEquals(plainText("&#xE000; &#x10FFFF; &#x110000;"), " \u{10FFFF} &#x110000;");
});

Deno.test("empty input is empty, and an unclosed < is kept", () => {
    assertEquals(plainText(""), "");
    assertEquals(plainText("a <b and c"), "a <b and c");
});

Deno.test("text kept in lines has a blank one between paragraphs, and none extra", () => {
    assertEquals(
        textWithLines("<p>a &amp; b<br />\nc</p>\n<ul>\n<li>d</li>\n<li>e</li>\n</ul>\n<p>f</p>\n"),
        "a & b\nc\n\nd\ne\n\nf",
    );
    assertEquals(textWithLines("<ul><li>d</li><li>e</li></ul>"), "d\ne");
    assertEquals(textWithLines("<p>a</p><p>b<br>c</p><pre>d\n  e</pre>"), "a\n\nb\nc\n\nd\n  e");
});
