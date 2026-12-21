import { assertAlmostEquals, assertEquals } from "@std/assert";
import { isDoubleTap, lockAxis, velocityOf, zoomKey } from "./gestures.ts";

Deno.test("velocity is the speed over the last 100 ms of samples", () => {
    const samples = [
        { time: 0, offset: 0 },
        { time: 150, offset: 100 },
        { time: 200, offset: 110 },
        { time: 240, offset: 150 },
    ];

    assertAlmostEquals(velocityOf(samples, 250), 50 / 90);
});

Deno.test("velocity is 0 for a finger that has stopped or has too few samples", () => {
    assertEquals(velocityOf([], 100), 0);
    assertEquals(velocityOf([{ time: 90, offset: 5 }], 100), 0);
    assertEquals(
        velocityOf([{ time: 0, offset: 0 }, { time: 50, offset: 80 }], 300),
        0,
    );
    assertEquals(
        velocityOf([{ time: 10, offset: 0 }, { time: 10, offset: 80 }], 20),
        0,
    );
});

Deno.test("a double-tap is a second tap soon enough and near enough to the first", () => {
    const first = { time: 1000, x: 100, y: 100 };

    assertEquals(isDoubleTap(undefined, first), false);
    assertEquals(isDoubleTap(first, { time: 1300, x: 110, y: 110 }), true);
    assertEquals(isDoubleTap(first, { time: 1301, x: 100, y: 100 }), false);
    assertEquals(isDoubleTap(first, { time: 1100, x: 125, y: 100 }), false);
});

Deno.test("a drag locks to the axis it moves along most once it is 8 px long", () => {
    assertEquals(lockAxis(3, 4), undefined);
    assertEquals(lockAxis(2, 9), "y");
    assertEquals(lockAxis(-9, 2), "x");
    assertEquals(lockAxis(0, -20), "y");
});

Deno.test("plus and equals zoom in, minus zooms out and zero resets", () => {
    assertEquals(zoomKey("+"), "in");
    assertEquals(zoomKey("="), "in");
    assertEquals(zoomKey("-"), "out");
    assertEquals(zoomKey("0"), "reset");
    assertEquals(zoomKey("ArrowRight"), undefined);
});
