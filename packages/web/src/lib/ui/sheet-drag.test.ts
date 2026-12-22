import { assertAlmostEquals, assertEquals } from "@std/assert";

// `svelte/motion` asks the window about reduced motion as it loads.
Object.defineProperty(globalThis, "window", {
    value: { matchMedia: () => ({ matches: false }) },
    configurable: true,
});
const { canScroll, shadeAt } = await import("./sheet-drag.ts");

const scroller = (scrollTop: number) => ({ scrollTop, scrollHeight: 300, clientHeight: 100 });

Deno.test("a downward drag scrolls back only a scroller that has left its top", () => {
    assertEquals(canScroll([scroller(0)], 20), false);
    assertEquals(canScroll([scroller(0.5)], 20), true);
    assertEquals(canScroll([scroller(200)], 20), true);
});

Deno.test("an upward drag scrolls only a scroller with a pixel or more left below", () => {
    assertEquals(canScroll([scroller(0)], -20), true);
    assertEquals(canScroll([scroller(199)], -20), true);
    assertEquals(canScroll([scroller(199.5)], -20), false);
    assertEquals(canScroll([scroller(200)], -20), false);
    assertEquals(canScroll([{ scrollTop: 0, scrollHeight: 100, clientHeight: 100 }], -20), false);
});

Deno.test("a drag with no scroller under it scrolls nothing", () => {
    assertEquals(canScroll([], 20), false);
    assertEquals(canScroll([], -20), false);
});

Deno.test("any of nested scrollers with room takes the drag", () => {
    assertEquals(canScroll([scroller(0), scroller(40)], 20), true);
    assertEquals(canScroll([scroller(200), scroller(40)], -20), true);
    assertEquals(canScroll([scroller(200), scroller(200)], -20), false);
});

Deno.test("the scrim fades from 1 at rest to 0 once the sheet is dragged its height", () => {
    assertEquals(shadeAt(0, 300), 1);
    assertEquals(shadeAt(150, 300), 0.5);
    assertAlmostEquals(shadeAt(0.75, 300), 0.9975);
    assertEquals(shadeAt(300, 300), 0);
    assertEquals(shadeAt(900, 300), 0);
});

Deno.test("the scrim stays for an upward drag and for a sheet with no height", () => {
    assertEquals(shadeAt(-40, 300), 1);
    assertEquals(shadeAt(40, 0), 1);
    assertEquals(shadeAt(0, 0), 1);
});
