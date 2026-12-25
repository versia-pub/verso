import { assertEquals } from "@std/assert";
import { characterCount, clippedTo, descriptionHint } from "./alt-text.ts";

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

Deno.test("the hint says when a description is as long as it can be", () => {
    assertEquals(descriptionHint(3999, 4000), "A sentence or two is enough.");
    assertEquals(descriptionHint(4000, 4000, "en"), "You've reached the 4,000 character limit.");
    assertEquals(descriptionHint(9000), "A sentence or two is enough.");
});
