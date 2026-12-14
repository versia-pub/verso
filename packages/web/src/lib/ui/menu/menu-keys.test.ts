import { assertEquals } from "@std/assert";
import { menuIndex } from "./menu-keys.ts";

Deno.test("the arrow keys move one item and wrap at the ends", () => {
    assertEquals(menuIndex(0, 3, "ArrowDown"), 1);
    assertEquals(menuIndex(2, 3, "ArrowDown"), 0);
    assertEquals(menuIndex(1, 3, "ArrowUp"), 0);
    assertEquals(menuIndex(0, 3, "ArrowUp"), 2);
    assertEquals(menuIndex(0, 1, "ArrowDown"), 0);
});

Deno.test("Home and End go to the first and last item", () => {
    assertEquals(menuIndex(1, 3, "Home"), 0);
    assertEquals(menuIndex(1, 3, "End"), 2);
});

Deno.test("with focus on no item, down goes to the first and up to the last", () => {
    assertEquals(menuIndex(-1, 3, "ArrowDown"), 0);
    assertEquals(menuIndex(-1, 3, "ArrowUp"), 2);
});

Deno.test("other keys and an empty menu move nowhere", () => {
    assertEquals(menuIndex(0, 3, "a"), undefined);
    assertEquals(menuIndex(0, 3, "ArrowLeft"), undefined);
    assertEquals(menuIndex(0, 3, "ArrowRight"), undefined);
    assertEquals(menuIndex(-1, 0, "ArrowDown"), undefined);
    assertEquals(menuIndex(-1, 0, "Home"), undefined);
});
