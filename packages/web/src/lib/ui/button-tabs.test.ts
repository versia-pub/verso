import { assertEquals } from "@std/assert";
import { nextTab } from "./button-tabs.ts";

Deno.test("the arrow keys move one tab and wrap at the ends", () => {
    assertEquals(nextTab(0, 3, "ArrowRight"), 1);
    assertEquals(nextTab(2, 3, "ArrowRight"), 0);
    assertEquals(nextTab(2, 3, "ArrowLeft"), 1);
    assertEquals(nextTab(0, 3, "ArrowLeft"), 2);
    assertEquals(nextTab(0, 4, "ArrowLeft"), 3);
});

Deno.test("Home and End go to the first and last tab", () => {
    assertEquals(nextTab(1, 3, "Home"), 0);
    assertEquals(nextTab(1, 3, "End"), 2);
});

Deno.test("a single tab stays put and other keys are left alone", () => {
    assertEquals(nextTab(0, 1, "ArrowRight"), 0);
    assertEquals(nextTab(0, 1, "ArrowLeft"), 0);
    assertEquals(nextTab(1, 3, "Enter"), undefined);
    assertEquals(nextTab(1, 3, "ArrowDown"), undefined);
    assertEquals(nextTab(1, 3, "ArrowUp"), undefined);
});
