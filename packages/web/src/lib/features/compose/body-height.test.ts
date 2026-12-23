import { assertEquals } from "@std/assert";
import { clampHeight, heightForKey } from "./body-height.ts";

const range = { min: 192, max: 500 };

Deno.test("a height is kept inside the range, in whole pixels", () => {
    assertEquals(clampHeight(100, range), 192);
    assertEquals(clampHeight(192, range), 192);
    assertEquals(clampHeight(300, range), 300);
    assertEquals(clampHeight(500, range), 500);
    assertEquals(clampHeight(900, range), 500);
    assertEquals(clampHeight(300.4, range), 300);
    assertEquals(clampHeight(300.6, range), 301);
});

Deno.test("the minimum wins over a maximum below it", () => {
    const short = { min: 192, max: 100 };

    assertEquals(clampHeight(50, short), 192);
    assertEquals(clampHeight(150, short), 192);
    assertEquals(clampHeight(400, short), 192);
    assertEquals(heightForKey("End", 192, short), 192);
});

Deno.test("the arrows step the height, down for taller, and stop at the limits", () => {
    assertEquals(heightForKey("ArrowDown", 300, range), 324);
    assertEquals(heightForKey("ArrowUp", 300, range), 276);
    assertEquals(heightForKey("ArrowDown", 490, range), 500);
    assertEquals(heightForKey("ArrowDown", 500, range), 500);
    assertEquals(heightForKey("ArrowUp", 200, range), 192);
    assertEquals(heightForKey("ArrowUp", 192, range), 192);
});

Deno.test("Home and End go to the limits, and Enter back to the automatic height", () => {
    assertEquals(heightForKey("Home", 300, range), 192);
    assertEquals(heightForKey("End", 300, range), 500);
    assertEquals(heightForKey("Enter", 300, range), "auto");
});

Deno.test("another key is left alone", () => {
    assertEquals(heightForKey("Escape", 300, range), undefined);
    assertEquals(heightForKey("ArrowLeft", 300, range), undefined);
    assertEquals(heightForKey(" ", 300, range), undefined);
});
