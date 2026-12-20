import { assertEquals } from "@std/assert";
import { parseEntry, snap, stepBy } from "./number-stepper.ts";

const range = { min: 12, max: 24, step: 1 };

Deno.test("a value outside the range is brought to its nearest end", () => {
    assertEquals(snap(5, range), 12);
    assertEquals(snap(99, range), 24);
    assertEquals(snap(12, range), 12);
    assertEquals(snap(24, range), 24);
});

Deno.test("a value between steps goes to the nearest step, counted from the minimum", () => {
    assertEquals(snap(16.4, range), 16);
    assertEquals(snap(16.6, range), 17);
    assertEquals(snap(13, { min: 10, max: 20, step: 5 }), 15);
});

Deno.test("a maximum that isn't on a step is never passed", () => {
    assertEquals(snap(20, { min: 10, max: 18, step: 5 }), 15);
});

Deno.test("decimal steps don't pick up floating point noise", () => {
    assertEquals(snap(0.30000000000000004, { min: 0, max: 1, step: 0.1 }), 0.3);
    assertEquals(stepBy(0.2, 1, { min: 0, max: 1, step: 0.1 }), 0.3);
});

Deno.test("a typed number is snapped, and anything else keeps the current value", () => {
    assertEquals(parseEntry("18", range, 16), 18);
    assertEquals(parseEntry(" 30 ", range, 16), 24);
    assertEquals(parseEntry("", range, 16), 16);
    assertEquals(parseEntry("   ", range, 16), 16);
    assertEquals(parseEntry("abc", range, 16), 16);
    assertEquals(parseEntry("1e999", range, 16), 16);
    assertEquals(parseEntry("-", range, 16), 16);
});

Deno.test("a step moves one way and stops at the ends", () => {
    assertEquals(stepBy(16, 1, range), 17);
    assertEquals(stepBy(16, -1, range), 15);
    assertEquals(stepBy(24, 1, range), 24);
    assertEquals(stepBy(12, -1, range), 12);
});
