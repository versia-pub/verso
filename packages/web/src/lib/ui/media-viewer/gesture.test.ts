import { assertAlmostEquals, assertEquals } from "@std/assert";
import {
    clamp,
    dismisses,
    groundFade,
    MAX_SCALE,
    panBy,
    pinch,
    STEP,
    stepScale,
    TAP_SCALE,
    toggleAt,
    UNZOOMED,
    type View,
    wheelPan,
    wheelPixels,
    wheelScale,
    zoomAt,
} from "./gesture.ts";

const stage = { width: 400, height: 300 };
const picture = { width: 400, height: 200 };
const origin = { x: 0, y: 0 };
const wide = { width: 400, height: 100 };

const assertView = (actual: View, expected: View): void => {
    assertAlmostEquals(actual.scale, expected.scale, 1e-9);
    assertAlmostEquals(actual.x, expected.x, 1e-9);
    assertAlmostEquals(actual.y, expected.y, 1e-9);
};

Deno.test("the unzoomed view is frozen", () => {
    assertEquals(Object.isFrozen(UNZOOMED), true);
});

Deno.test("clamp keeps the scale between the minimum and the maximum", () => {
    assertEquals(clamp({ scale: 9, x: 0, y: 0 }, picture, stage).scale, MAX_SCALE);
    assertEquals(clamp({ scale: 0.2, x: 50, y: 50 }, picture, stage), UNZOOMED);
});

Deno.test("clamp resets any offset at scale 1", () => {
    assertEquals(clamp({ scale: 1, x: 30, y: -20 }, picture, stage), UNZOOMED);
});

Deno.test("clamp centres an axis where the picture is smaller than the stage and limits the other", () => {
    const result = clamp({ scale: 2, x: 500, y: 90 }, wide, stage);

    assertView(result, { scale: 2, x: 200, y: 0 });
});

Deno.test("clamp limits each axis to half the overflow in both directions", () => {
    const big = { width: 400, height: 400 };

    assertView(clamp({ scale: 2, x: -999, y: -999 }, big, stage), { scale: 2, x: -200, y: -250 });
    assertView(clamp({ scale: 2, x: 999, y: 999 }, big, stage), { scale: 2, x: 200, y: 250 });
});

Deno.test("clamp does not change its input", () => {
    const view = { scale: 9, x: 999, y: 999 };

    clamp(view, picture, stage);

    assertEquals(view, { scale: 9, x: 999, y: 999 });
});

Deno.test("zoomAt at the centre keeps the offset and sets the scale", () => {
    assertView(zoomAt(UNZOOMED, 2, origin, picture, stage), { scale: 2, x: 0, y: 0 });
});

Deno.test("zoomAt keeps the picture point under the cursor fixed", () => {
    const big = { width: 400, height: 300 };
    const at = { x: 100, y: 80 };
    const start = { scale: 1, x: 0, y: 0 };

    const result = zoomAt(start, 2, at, big, stage);

    assertView(result, { scale: 2, x: -100, y: -80 });
    // The picture point under `at` before, mapped through the new view
    const before = { x: (at.x - start.x) / start.scale, y: (at.y - start.y) / start.scale };
    assertAlmostEquals(before.x * result.scale + result.x, at.x);
    assertAlmostEquals(before.y * result.scale + result.y, at.y);
});

Deno.test("zoomAt a corner is limited by the picture's edges", () => {
    const big = { width: 400, height: 300 };

    const result = zoomAt(UNZOOMED, 2, { x: 200, y: 150 }, big, stage);

    assertView(result, { scale: 2, x: -200, y: -150 });
});

Deno.test("zoomAt clamps the scale to the maximum and keeps the point fixed", () => {
    const big = { width: 800, height: 800 };
    const at = { x: 40, y: 20 };

    const result = zoomAt({ scale: 2, x: 10, y: 10 }, 99, at, big, stage);

    assertEquals(result.scale, MAX_SCALE);
    assertAlmostEquals(at.x - (at.x - 10) * 2, result.x);
    assertAlmostEquals(at.y - (at.y - 10) * 2, result.y);
});

Deno.test("zoomAt below the minimum returns the unzoomed view", () => {
    assertView(zoomAt({ scale: 2, x: 50, y: 0 }, 0.1, { x: 5, y: 5 }, picture, stage), UNZOOMED);
});

Deno.test("panBy moves the view", () => {
    const view = { scale: 2, x: 0, y: 0 };
    const big = { width: 400, height: 400 };

    assertView(panBy(view, { x: 30, y: -40 }, big, stage), { scale: 2, x: 30, y: -40 });
});

Deno.test("panBy stops at each edge", () => {
    const view = { scale: 2, x: 0, y: 0 };
    const big = { width: 400, height: 400 };

    assertView(panBy(view, { x: 999, y: 999 }, big, stage), { scale: 2, x: 200, y: 250 });
    assertView(panBy(view, { x: -999, y: -999 }, big, stage), { scale: 2, x: -200, y: -250 });
});

Deno.test("panBy leaves a small axis centred", () => {
    const view = { scale: 2, x: 0, y: 0 };

    assertView(panBy(view, { x: 50, y: 50 }, wide, stage), { scale: 2, x: 50, y: 0 });
});

Deno.test("a pinch of ratio 1 with a moved midpoint is a pure pan", () => {
    const start = { scale: 2, x: 0, y: 0 };
    const big = { width: 400, height: 400 };

    const result = pinch(start, { x: 10, y: 10 }, { x: 40, y: 0 }, 1, big, stage);

    assertView(result, { scale: 2, x: 30, y: -10 });
});

Deno.test("a pinch zooms about the start midpoint", () => {
    const big = { width: 800, height: 800 };
    const mid = { x: 50, y: 20 };

    const result = pinch(UNZOOMED, mid, mid, 2, big, stage);

    assertView(result, { scale: 2, x: -50, y: -20 });
});

Deno.test("a pinch that also moves zooms about where it started, then follows the fingers", () => {
    const big = { width: 800, height: 800 };

    const result = pinch(UNZOOMED, { x: 10, y: 10 }, { x: 40, y: 0 }, 2, big, stage);

    assertView(result, { scale: 2, x: 20, y: -20 });
});

Deno.test("a pinch past the limits clamps the scale", () => {
    const big = { width: 800, height: 800 };

    assertEquals(pinch(UNZOOMED, origin, origin, 100, big, stage).scale, MAX_SCALE);
    assertView(pinch({ scale: 2, x: 0, y: 0 }, origin, origin, 0.01, big, stage), UNZOOMED);
});

Deno.test("a pinch treats a ratio that is zero, negative or not finite as 1", () => {
    const start = { scale: 2, x: 10, y: 10 };
    const big = { width: 400, height: 400 };

    for (const ratio of [0, -2, NaN, Infinity, -Infinity]) {
        assertView(pinch(start, origin, origin, ratio, big, stage), start);
    }
});

Deno.test("toggleAt zooms an unzoomed view to the tap scale at the point", () => {
    const big = { width: 800, height: 800 };

    const result = toggleAt(UNZOOMED, { x: 20, y: 10 }, big, stage);

    assertView(result, { scale: TAP_SCALE, x: 20 - 20 * TAP_SCALE, y: 10 - 10 * TAP_SCALE });
});

Deno.test("toggleAt unzooms a zoomed view", () => {
    assertView(toggleAt({ scale: 1.5, x: 10, y: 0 }, origin, picture, stage), UNZOOMED);
});

Deno.test("wheelScale zooms in for a negative delta and out for a positive one", () => {
    assertEquals(wheelScale(2, 0), 2);
    assertEquals(wheelScale(2, -100) > 2, true);
    assertEquals(wheelScale(2, 100) < 2, true);
    assertAlmostEquals(wheelScale(1, -10), Math.exp(0.1));
});

Deno.test("a wheel turn zooms no more than 25 px of it would, either way", () => {
    assertAlmostEquals(wheelScale(1, -100), Math.exp(0.25));
    assertAlmostEquals(wheelScale(1, 400), Math.exp(-0.25));
    assertAlmostEquals(wheelScale(1, -25), Math.exp(0.25));
});

Deno.test("stepScale multiplies or divides by the step", () => {
    assertEquals(stepScale(1.5, 1), 1.5 * STEP);
    assertEquals(stepScale(3, -1), 3 / STEP);
});

Deno.test("stepScale stops at the maximum and the minimum", () => {
    assertEquals(stepScale(3, 1), MAX_SCALE);
    assertEquals(stepScale(MAX_SCALE, 1), MAX_SCALE);
    assertEquals(stepScale(1, -1), 1);
});

Deno.test("stepScale snaps to the minimum when within a thousandth of it", () => {
    assertEquals(stepScale(2.0004, -1), 1);
    assertEquals(stepScale(1.0004, 1) > 1, true);
    assertEquals(stepScale(1.4, -1), 1);
});

Deno.test("a drag dismisses past a quarter of the stage in either direction", () => {
    assertEquals(dismisses(75, 0, 300), false);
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

Deno.test("the ground fades from 1 at rest to 0.3 at half the stage", () => {
    assertAlmostEquals(groundFade(0, 300), 1);
    assertAlmostEquals(groundFade(75, 300), 0.65);
    assertAlmostEquals(groundFade(150, 300), 0.3);
    assertAlmostEquals(groundFade(900, 300), 0.3);
});

Deno.test("the ground fades the same for an upward drag", () => {
    assertAlmostEquals(groundFade(-75, 300), 0.65);
    assertAlmostEquals(groundFade(-900, 300), 0.3);
});

Deno.test("the ground does not fade on a stage with no height", () => {
    assertEquals(groundFade(50, 0), 1);
    assertEquals(groundFade(0, 0), 1);
});

Deno.test("a drag of nothing at no speed does not dismiss", () => {
    assertEquals(dismisses(0, 0, 0), false);
});

Deno.test("a wheel turn is in pixels as is, 16 px a line and 800 px a page", () => {
    assertEquals(wheelPixels(10, 0), 10);
    assertEquals(wheelPixels(3, 1), 48);
    assertEquals(wheelPixels(-1, 2), -800);
});

Deno.test("a wheel pan is the turn in pixels on each axis, by pixels, lines or pages", () => {
    assertEquals(wheelPan(6, -4, 0, false), { x: 6, y: -4 });
    assertEquals(wheelPan(2, 3, 1, false), { x: 32, y: 48 });
    assertEquals(wheelPan(0, 1, 2, false), { x: 0, y: 800 });
});

Deno.test("shift turns a vertical-only wheel pan into a horizontal one", () => {
    assertEquals(wheelPan(0, 10, 0, true), { x: 10, y: 0 });
    assertEquals(wheelPan(0, 2, 1, true), { x: 32, y: 0 });
});

Deno.test("shift leaves a wheel pan that already has a horizontal turn as it is", () => {
    assertEquals(wheelPan(5, 10, 0, true), { x: 5, y: 10 });
});

Deno.test("a wheel pan with no turn is no pan", () => {
    assertEquals(wheelPan(0, 0, 0, false), { x: 0, y: 0 });
    assertEquals(wheelPan(0, 0, 0, true), { x: 0, y: 0 });
});
