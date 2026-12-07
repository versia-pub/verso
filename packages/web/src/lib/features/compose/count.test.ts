import { assertEquals } from "@std/assert";
import { countText, remaining } from "./count.ts";

Deno.test("plain text counts its characters", () => {
    assertEquals(countText("Hello"), 5);
    assertEquals(countText(""), 0);
});

Deno.test("an emoji sequence counts as one character", () => {
    assertEquals(countText("👩‍👩‍👧‍👦"), 1);
});

Deno.test("a web address counts as 23 characters however long it is", () => {
    const url = "https://social.example/@alice/statuses/0123456789/with/a/very/long/path?q=1";

    assertEquals(countText(url), 23);
    assertEquals(countText(`see ${url} now`), 4 + 23 + 4);
});

Deno.test("an address that isn't http or https isn't shortened", () => {
    const address = "mailto:alice@example.com";

    assertEquals(countText(address), [...address].length);
});

Deno.test("a mention of a remote account counts as its username", () => {
    assertEquals(countText("@alice@remote.example hi"), "@alice hi".length);
});

Deno.test("a mention of a local account counts in full", () => {
    assertEquals(countText("@alice hi"), 9);
});

Deno.test("what is left counts the content warning too", () => {
    assertEquals(remaining("Hello", "", 500), 495);
    assertEquals(remaining("Hello", "cw", 500), 493);
    assertEquals(remaining("Hello", "", 3), -2);
});

Deno.test("a link's trailing period is left out of it", () => {
    assertEquals(countText("https://social.example/path."), 23 + 1);
});

Deno.test("a bare www address isn't shortened", () => {
    assertEquals(countText("www.example.com/some/path"), "www.example.com/some/path".length);
});

Deno.test("each of two links counts as 23 characters", () => {
    assertEquals(countText("https://a.example/1 and http://b.example/2"), 23 + 5 + 23);
});
