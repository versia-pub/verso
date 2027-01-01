import { assertEquals } from "@std/assert";
import type { CustomEmoji } from "../../api/mod.ts";
import { emojifyHtml, emojiParts } from "./emoji.ts";

const emoji = (
    shortcode: string,
    static_url = `https://a.example/${shortcode}.png`,
): CustomEmoji => ({
    shortcode,
    url: static_url,
    static_url,
    visible_in_picker: true,
    category: null,
});

Deno.test("html shows a known shortcode in its text as a picture and leaves its tags alone", () => {
    const html = '<p>Hi :blob: <a href="https://a.example/:blob:">:blob:</a></p>';

    assertEquals(
        emojifyHtml(html, [emoji("blob")]),
        '<p>Hi <img class="emoji" src="https://a.example/blob.png" alt=":blob:" title=":blob:"> ' +
            '<a href="https://a.example/:blob:"><img class="emoji" src="https://a.example/blob.png" ' +
            'alt=":blob:" title=":blob:"></a></p>',
    );
});

Deno.test("html leaves an unknown shortcode as it is and escapes the picture's address", () => {
    assertEquals(emojifyHtml("<p>:nope:</p>", [emoji("blob")]), "<p>:nope:</p>");
    assertEquals(
        emojifyHtml("<p>:blob:</p>", [emoji("blob", 'https://a.example/"><script>.png')]),
        '<p><img class="emoji" src="https://a.example/&quot;&gt;&lt;script&gt;.png" ' +
            'alt=":blob:" title=":blob:"></p>',
    );
});

Deno.test("text is cut into words and emojis, keeping an unknown shortcode as words", () => {
    const blob = emoji("blob");

    assertEquals(emojiParts("Al :blob::blob: :nope: x", [blob]), [
        { type: "text", text: "Al " },
        { type: "emoji", emoji: blob },
        { type: "emoji", emoji: blob },
        { type: "text", text: " " },
        { type: "text", text: ":nope:" },
        { type: "text", text: " x" },
    ]);
});

Deno.test("text with no emojis is one part, and no text is none", () => {
    assertEquals(emojiParts("Alice", []), [{ type: "text", text: "Alice" }]);
    assertEquals(emojiParts("", []), []);
});

Deno.test("html leaves a shortcode in an attribute value alone, even after a > in the value", () => {
    const blob = emoji("blob");
    const img = '<img class="emoji" src="https://a.example/blob.png" alt=":blob:" title=":blob:">';

    assertEquals(
        emojifyHtml('<a title=":blob:">:blob:</a>', [blob]),
        `<a title=":blob:">${img}</a>`,
    );
    assertEquals(
        emojifyHtml("<a title=\"a > :blob: b\" href='c > :blob:'>:blob:</a>", [blob]),
        `<a title="a > :blob: b" href='c > :blob:'>${img}</a>`,
    );
});

Deno.test("a one-character shortcode stays as text, even with an emoji of that name", () => {
    const a = emoji("a");

    assertEquals(emojifyHtml("<p>:a:</p>", [a]), "<p>:a:</p>");
    assertEquals(emojiParts("x :a: y", [a]), [{ type: "text", text: "x :a: y" }]);
});

Deno.test("a shortcode with an underscore names its emoji", () => {
    const blobCat = emoji("blob_cat");
    const img =
        '<img class="emoji" src="https://a.example/blob_cat.png" alt=":blob_cat:" title=":blob_cat:">';

    assertEquals(emojifyHtml("<p>:blob_cat:</p>", [blobCat]), `<p>${img}</p>`);
    assertEquals(emojiParts("Hi :blob_cat:", [blobCat]), [
        { type: "text", text: "Hi " },
        { type: "emoji", emoji: blobCat },
    ]);
});

Deno.test("text shows a remote emoji named with its domain, which may have a port", () => {
    const remote = emoji("blob@a.example:8080");

    assertEquals(emojiParts(":blob@a.example:8080:", [remote]), [{ type: "emoji", emoji: remote }]);
});
