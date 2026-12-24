import { assertEquals, assertStrictEquals } from "@std/assert";
import { focusAt, focusParam, focusPosition, nudgedFocus, objectPosition } from "./focus.ts";

Deno.test("the centre, the top left and the bottom right of a box are told apart", () => {
    assertEquals(focusAt(50, 25, 100, 50), { x: 0, y: 0 });
    assertEquals(focusAt(0, 0, 100, 50), { x: -1, y: 1 });
    assertEquals(focusAt(100, 50, 100, 50), { x: 1, y: -1 });
});

Deno.test("a point outside the box is clamped to its edge", () => {
    assertEquals(focusAt(-20, 500, 100, 50), { x: -1, y: -1 });
    assertEquals(focusAt(300, -5, 100, 50), { x: 1, y: 1 });
});

Deno.test("a focus is rounded to two decimals", () => {
    assertEquals(focusAt(1, 1, 3, 3), { x: -0.33, y: 0.33 });
});

Deno.test("a box with no size has its focus at the centre", () => {
    assertEquals(focusAt(5, 5, 0, 0), { x: 0, y: 0 });
});

Deno.test("the marker is drawn at the centre when there is no focus", () => {
    assertEquals(focusPosition(null), { left: "50%", top: "50%" });
    assertEquals(focusPosition({ x: 0, y: 0 }), { left: "50%", top: "50%" });
});

Deno.test("the marker of a focus is placed from the left and from the top", () => {
    assertEquals(focusPosition({ x: -1, y: 1 }), { left: "0%", top: "0%" });
    assertEquals(focusPosition({ x: 1, y: -1 }), { left: "100%", top: "100%" });
    assertEquals(focusPosition({ x: 0.33, y: -0.5 }), { left: "66.5%", top: "75%" });
});

Deno.test("a cropped preview is centred without a focus and follows it with one", () => {
    assertEquals(objectPosition(null), "50% 50%");
    assertEquals(objectPosition({ x: -1, y: 1 }), "0% 0%");
    assertEquals(objectPosition({ x: 0.5, y: 0 }), "75% 50%");
});

Deno.test("the API gets a focus as x,y and nothing when there is none", () => {
    assertEquals(focusParam(null), undefined);
    assertEquals(focusParam({ x: 0.25, y: -0.5 }), "0.25,-0.5");
    assertEquals(focusParam({ x: 0, y: 0 }), "0,0");
    assertEquals(focusParam({ x: 1e-7, y: -1e-7 }), "0,0");
    assertEquals(focusParam({ x: 0.1234, y: -1 }), "0.1234,-1");
});

Deno.test("a nudge moves the focus from the centre when there is none", () => {
    assertEquals(nudgedFocus(null, 0.1, -0.1), { x: 0.1, y: -0.1 });
});

Deno.test("nudging adds no float noise and stops at the edges", () => {
    assertEquals(nudgedFocus({ x: 0.1, y: 0.9 }, 0.2, 0.2), { x: 0.3, y: 1 });
    assertEquals(nudgedFocus({ x: -0.95, y: 0 }, -0.1, 0), { x: -1, y: 0 });
});

Deno.test("a value that rounds to a negative zero is a plain zero", () => {
    assertStrictEquals(nudgedFocus({ x: -0.004, y: -0.004 }, 0, 0).x, 0);
    assertStrictEquals(nudgedFocus({ x: -0.004, y: -0.004 }, 0, 0).y, 0);
});
