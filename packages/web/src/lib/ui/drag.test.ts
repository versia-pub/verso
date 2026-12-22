import { assertAlmostEquals, assertEquals } from "@std/assert";
import { dismisses, lockAxis, velocityOf } from "./drag.ts";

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

Deno.test("a drag locks to the axis it moves along most once it is 8 px long", () => {
    assertEquals(lockAxis(3, 4), undefined);
    assertEquals(lockAxis(2, 9), "y");
    assertEquals(lockAxis(-9, 2), "x");
    assertEquals(lockAxis(0, -20), "y");
});

Deno.test("a drag dismisses past a quarter of the height in either direction", () => {
    assertEquals(dismisses(75, 0, 300), false);
    assertEquals(dismisses(75.5, 0, 300), true);
    assertEquals(dismisses(76, 0, 300), true);
    assertEquals(dismisses(-75, 0, 300), false);
    assertEquals(dismisses(-76, 0, 300), true);
});

Deno.test("a fast flick the same way as the drag dismisses", () => {
    assertEquals(dismisses(30, 0.6, 300), true);
    assertEquals(dismisses(-30, -0.6, 300), true);
    assertEquals(dismisses(30, 0.5, 300), false);
});

Deno.test("a fast flick the opposite way does not dismiss", () => {
    assertEquals(dismisses(30, -0.9, 300), false);
    assertEquals(dismisses(-30, 0.9, 300), false);
});

Deno.test("a tiny drag does not dismiss however fast", () => {
    assertEquals(dismisses(24, 2, 300), false);
    assertEquals(dismisses(-24, -2, 300), false);
    assertEquals(dismisses(0, 2, 300), false);
    assertEquals(dismisses(25, 2, 300), true);
});

Deno.test("a drag of nothing at no speed does not dismiss, even with no height", () => {
    assertEquals(dismisses(0, 0, 0), false);
    assertEquals(dismisses(0, 0, 300), false);
});
