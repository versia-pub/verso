import { assertEquals } from "@std/assert";
import { emojiInsertion } from "./emoji-insertion.ts";

Deno.test("a Unicode emoji is inserted as it is", () => {
    assertEquals(emojiInsertion("word", "word", "👋", false), "👋");
});

Deno.test("a custom emoji gets a space where a word or colon touches it", () => {
    assertEquals(emojiInsertion("hi", "there", ":a:", true), " :a: ");
    assertEquals(emojiInsertion(":a:", ":b:", ":c:", true), " :c: ");
    assertEquals(emojiInsertion("über", "日本", ":a:", true), " :a: ");
    assertEquals(emojiInsertion("1", "2", ":a:", true), " :a: ");
});

Deno.test("a custom emoji needs no space after whitespace, at an end or next to punctuation", () => {
    assertEquals(emojiInsertion("", "", ":a:", true), ":a:");
    assertEquals(emojiInsertion("hi ", " there", ":a:", true), ":a:");
    assertEquals(emojiInsertion("line\n", "\nline", ":a:", true), ":a:");
    assertEquals(emojiInsertion("(", ")", ":a:", true), ":a:");
    assertEquals(emojiInsertion("**", "**", ":a:", true), ":a:");
    assertEquals(emojiInsertion("_", "_", ":a:", true), ":a:");
    assertEquals(emojiInsertion("x￼", "￼y", ":a:", true), ":a:");
});

Deno.test("an emoji character next to the cursor doesn't call for a space", () => {
    assertEquals(emojiInsertion("👨‍👩‍👧", "🇫🇷", ":a:", true), ":a:");
    assertEquals(emojiInsertion("👋🏽", "👋🏽", ":a:", true), ":a:");
    assertEquals(emojiInsertion("❤️", "1️⃣", ":a:", true), ":a: ");
});
