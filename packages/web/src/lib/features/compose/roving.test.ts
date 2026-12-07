import { assertEquals } from "@std/assert";
import { nextIndex } from "./roving.ts";

Deno.test("the next key moves forward and wraps past the end", () => {
    assertEquals(nextIndex(1, 4, "ArrowRight", "horizontal"), 2);
    assertEquals(nextIndex(3, 4, "ArrowRight", "horizontal"), 0);
});

Deno.test("the previous key moves back and wraps past the start", () => {
    assertEquals(nextIndex(2, 4, "ArrowLeft", "horizontal"), 1);
    assertEquals(nextIndex(0, 4, "ArrowLeft", "horizontal"), 3);
});

Deno.test("a vertical set moves with up and down, not left and right", () => {
    assertEquals(nextIndex(0, 3, "ArrowDown", "vertical"), 1);
    assertEquals(nextIndex(0, 3, "ArrowUp", "vertical"), 2);
    assertEquals(nextIndex(0, 3, "ArrowRight", "vertical"), undefined);
});

Deno.test("a horizontal set ignores up and down", () => {
    assertEquals(nextIndex(0, 3, "ArrowDown", "horizontal"), undefined);
});

Deno.test("home and end go to the first and last", () => {
    assertEquals(nextIndex(2, 5, "Home", "vertical"), 0);
    assertEquals(nextIndex(2, 5, "End", "horizontal"), 4);
});

Deno.test("an empty set and other keys move nowhere", () => {
    assertEquals(nextIndex(0, 0, "ArrowDown", "vertical"), undefined);
    assertEquals(nextIndex(0, 3, "a", "vertical"), undefined);
});
