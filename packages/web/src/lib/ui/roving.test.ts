import { assertEquals } from "@std/assert";
import { nextIndex } from "./roving.ts";

Deno.test("the next key moves forward and wraps past the end", () => {
    assertEquals(nextIndex(1, 4, "ArrowRight", "horizontal"), 2);
    assertEquals(nextIndex(3, 4, "ArrowRight", "horizontal"), 0);
    assertEquals(nextIndex(0, 3, "ArrowDown", "vertical"), 1);
    assertEquals(nextIndex(2, 3, "ArrowDown", "vertical"), 0);
});

Deno.test("the previous key moves back and wraps past the start", () => {
    assertEquals(nextIndex(2, 4, "ArrowLeft", "horizontal"), 1);
    assertEquals(nextIndex(0, 4, "ArrowLeft", "horizontal"), 3);
    assertEquals(nextIndex(1, 3, "ArrowUp", "vertical"), 0);
    assertEquals(nextIndex(0, 3, "ArrowUp", "vertical"), 2);
});

Deno.test("a set of one stays put", () => {
    assertEquals(nextIndex(0, 1, "ArrowRight", "horizontal"), 0);
    assertEquals(nextIndex(0, 1, "ArrowLeft", "horizontal"), 0);
    assertEquals(nextIndex(0, 1, "ArrowDown", "vertical"), 0);
    assertEquals(nextIndex(0, 1, "ArrowUp", "vertical"), 0);
});

Deno.test("home and end go to the first and last", () => {
    assertEquals(nextIndex(2, 5, "Home", "vertical"), 0);
    assertEquals(nextIndex(2, 5, "End", "horizontal"), 4);
    assertEquals(nextIndex(1, 3, "Home", "horizontal"), 0);
    assertEquals(nextIndex(1, 3, "End", "vertical"), 2);
});

Deno.test("with focus on no item, next goes to the first and previous to the last", () => {
    assertEquals(nextIndex(-1, 3, "ArrowDown", "vertical"), 0);
    assertEquals(nextIndex(-1, 3, "ArrowUp", "vertical"), 2);
    assertEquals(nextIndex(-1, 3, "ArrowRight", "horizontal"), 0);
    assertEquals(nextIndex(-1, 3, "ArrowLeft", "horizontal"), 2);
    assertEquals(nextIndex(-1, 1, "ArrowLeft", "horizontal"), 0);
});

Deno.test("the other axis's arrows and other keys move nowhere", () => {
    assertEquals(nextIndex(0, 3, "ArrowRight", "vertical"), undefined);
    assertEquals(nextIndex(0, 3, "ArrowLeft", "vertical"), undefined);
    assertEquals(nextIndex(0, 3, "ArrowDown", "horizontal"), undefined);
    assertEquals(nextIndex(0, 3, "ArrowUp", "horizontal"), undefined);
    assertEquals(nextIndex(0, 3, "a", "vertical"), undefined);
    assertEquals(nextIndex(1, 3, "Enter", "horizontal"), undefined);
});

Deno.test("an empty set moves nowhere", () => {
    assertEquals(nextIndex(0, 0, "ArrowDown", "vertical"), undefined);
    assertEquals(nextIndex(-1, 0, "ArrowDown", "vertical"), undefined);
    assertEquals(nextIndex(-1, 0, "Home", "vertical"), undefined);
});
