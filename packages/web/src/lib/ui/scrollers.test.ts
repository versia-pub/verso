import { assertEquals } from "@std/assert";
import { canScroll } from "./scrollers.ts";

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
