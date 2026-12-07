import { assertEquals } from "@std/assert";
import { placeNear } from "./placement.ts";

const viewport = { width: 400, height: 300 };
const size = { width: 100, height: 40 };

Deno.test("a popover starts at the anchor's left edge", () => {
    const place = placeNear({ left: 150, top: 100, bottom: 120 }, size, viewport, 8, "below");

    assertEquals(place.left, 150);
});

Deno.test("a popover is held a gap inside the left edge of the viewport", () => {
    const place = placeNear({ left: 2, top: 100, bottom: 120 }, size, viewport, 8, "below");

    assertEquals(place.left, 8);
});

Deno.test("a popover is held a gap inside the right edge of the viewport", () => {
    const place = placeNear({ left: 390, top: 100, bottom: 120 }, size, viewport, 8, "below");

    assertEquals(place.left, 292);
});

Deno.test("a popover preferring above sits above when it fits", () => {
    const place = placeNear({ left: 50, top: 100, bottom: 120 }, size, viewport, 8, "above");

    assertEquals(place.top, 52);
});

Deno.test("a popover preferring above flips below near the top of the viewport", () => {
    const place = placeNear({ left: 50, top: 30, bottom: 50 }, size, viewport, 8, "above");

    assertEquals(place.top, 58);
});

Deno.test("a popover preferring below sits below when it fits", () => {
    const place = placeNear({ left: 50, top: 100, bottom: 120 }, size, viewport, 8, "below");

    assertEquals(place.top, 128);
});

Deno.test("a popover preferring below flips above near the bottom of the viewport", () => {
    const place = placeNear({ left: 50, top: 270, bottom: 290 }, size, viewport, 8, "below");

    assertEquals(place.top, 222);
});

Deno.test("a popover preferring below stays below when neither side fits", () => {
    const place = placeNear(
        { left: 50, top: 20, bottom: 40 },
        { width: 100, height: 290 },
        viewport,
        8,
        "below",
    );

    assertEquals(place.top, 48);
});

Deno.test("a popover preferring above stays above when it exactly leaves the gap", () => {
    const place = placeNear({ left: 50, top: 56, bottom: 76 }, size, viewport, 8, "above");

    assertEquals(place.top, 8);
});

Deno.test("a popover preferring below stays below when its bottom lands on the viewport edge", () => {
    const place = placeNear({ left: 50, top: 232, bottom: 252 }, size, viewport, 8, "below");

    assertEquals(place.top, 260);
});
