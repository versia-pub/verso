import { assertEquals } from "@std/assert";
import { characterCount, clippedTo } from "./alt-text.ts";

Deno.test("an emoji counts as one character", () => {
    assertEquals(characterCount("a😀b"), 3);
    assertEquals(characterCount(""), 0);
});

Deno.test("text within the limit is left alone", () => {
    assertEquals(clippedTo("a😀b", 3), "a😀b");
});

Deno.test("text over the limit is cut by characters, never in the middle of one", () => {
    assertEquals(clippedTo("a😀b", 2), "a😀");
    assertEquals(clippedTo("😀😀😀", 1), "😀");
});
