import { assert, assertEquals } from "@std/assert";
import { HOLD, pullOffset } from "./pull-refresh.ts";

Deno.test("the page stays until the finger is past the slop, and for an upward drag", () => {
    assertEquals([pullOffset(-200), pullOffset(0), pullOffset(8)], [0, 0, 0]);
});

Deno.test("the page follows a longer pull further, and never past 140 px", () => {
    const offsets = [9, 40, 128, 400, 10_000].map(pullOffset);

    assert(offsets[0] > 0 && offsets[0] < 1);
    assert(offsets.every((offset, i) => i === 0 || offset > offsets[i - 1]));
    assert(offsets.every((offset) => offset <= 140));
});

Deno.test("a finger travel of 130 px reaches the threshold, and 120 px doesn't", () => {
    assert(pullOffset(130) >= HOLD);
    assert(pullOffset(120) < HOLD);
});
