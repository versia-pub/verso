import { assertEquals } from "@std/assert";
import { isDoubleTap, zoomKey } from "./gestures.ts";

Deno.test("a double-tap is a second tap soon enough and near enough to the first", () => {
    const first = { time: 1000, x: 100, y: 100 };

    assertEquals(isDoubleTap(undefined, first), false);
    assertEquals(isDoubleTap(first, { time: 1300, x: 110, y: 110 }), true);
    assertEquals(isDoubleTap(first, { time: 1301, x: 100, y: 100 }), false);
    assertEquals(isDoubleTap(first, { time: 1100, x: 125, y: 100 }), false);
});

Deno.test("plus and equals zoom in, minus zooms out and zero resets", () => {
    assertEquals(zoomKey("+"), "in");
    assertEquals(zoomKey("="), "in");
    assertEquals(zoomKey("-"), "out");
    assertEquals(zoomKey("0"), "reset");
    assertEquals(zoomKey("ArrowRight"), undefined);
});
