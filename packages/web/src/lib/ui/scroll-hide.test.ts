import { assertEquals } from "@std/assert";
import { scrolledTo, type ScrollHide, shownAt } from "./scroll-hide.ts";

const FURTHEST = 2000;

/** The state after each of `positions` in turn. */
const scroll = (
    state: ScrollHide,
    positions: readonly number[],
    furthest = FURTHEST,
): ScrollHide => positions.reduce((at, position) => scrolledTo(at, position, furthest), state);

/** A page scrolled down from the top to `position`, with the button hidden. */
const hiddenAt = (position: number): ScrollHide => scroll(shownAt(0, FURTHEST), [position]);

Deno.test("scrolling down 16px hides the button, over one event or several", () => {
    assertEquals(scroll(shownAt(100, FURTHEST), [116]).hidden, true);
    assertEquals(scroll(shownAt(100, FURTHEST), [105, 110, 116]).hidden, true);
});

Deno.test("scrolling down less than 16px leaves the button shown", () => {
    assertEquals(scroll(shownAt(100, FURTHEST), [108, 115]).hidden, false);
});

Deno.test("scrolling up 16px brings the button back, and less doesn't", () => {
    const hidden = hiddenAt(600);

    assertEquals(scroll(hidden, [590, 584]).hidden, false);
    assertEquals(scroll(hidden, [590, 585]).hidden, true);
});

Deno.test("jitter never toggles the button, as the distance starts over when it turns", () => {
    const jitter = [510, 500, 512, 498, 510, 500];

    assertEquals(scroll(shownAt(500, FURTHEST), jitter).hidden, false);
    assertEquals(scroll(hiddenAt(500), [490, 500, 488, 502, 490]).hidden, true);
});

Deno.test("an event that doesn't move keeps the distance travelled", () => {
    assertEquals(scroll(shownAt(100, FURTHEST), [110, 110, 116]).hidden, true);
});

Deno.test("arriving at the top shows the button, however short the way up", () => {
    const hidden = scroll(shownAt(0, FURTHEST), [20]);

    assertEquals(hidden.hidden, true);
    assertEquals(scroll(hidden, [8]).hidden, false);
    assertEquals(scroll(hidden, [9]).hidden, true);
});

Deno.test("a bounce past the top counts as the top", () => {
    const bounced = scroll(hiddenAt(600), [-40]);

    assertEquals(bounced, { hidden: false, position: 0, furthest: FURTHEST, travel: -600 });
    assertEquals(scroll(bounced, [-60, -20, 0]).hidden, false);
});

Deno.test("a bounce past the bottom and back doesn't bring the button back", () => {
    const bottom = hiddenAt(FURTHEST);

    const bounced = scroll(bottom, [FURTHEST + 80, FURTHEST + 40, FURTHEST]);

    assertEquals(bounced, bottom);
});

Deno.test("a page that gets shorter doesn't count as scrolling up", () => {
    const shorter = scrolledTo(hiddenAt(1500), 1000, 1000);

    assertEquals(shorter.hidden, true);
});

Deno.test("a row added or removed above the screen doesn't count as scrolling", () => {
    const added = scrolledTo(shownAt(800, FURTHEST), 920, FURTHEST + 120);
    const removed = scrolledTo(hiddenAt(800), 680, FURTHEST - 120);

    assertEquals([added.hidden, removed.hidden], [false, true]);
    // The next scroll counts from where the page moved to.
    assertEquals(scrolledTo(added, 935, FURTHEST + 120).hidden, false);
    assertEquals(scrolledTo(added, 936, FURTHEST + 120).hidden, true);
});

Deno.test("scrolling a pixel at a time adds up", () => {
    const steps = Array.from({ length: 16 }, (_, i) => 101 + i);

    assertEquals(scroll(shownAt(100, FURTHEST), steps).hidden, true);
});

Deno.test("scrolling counts while the page grows below the screen", () => {
    assertEquals(scrolledTo(shownAt(800, FURTHEST), 840, FURTHEST + 900).hidden, true);
});

Deno.test("a page that can't scroll shows the button", () => {
    assertEquals(scroll(shownAt(0, 0), [40, -40, 0], 0).hidden, false);
    assertEquals(scrolledTo(hiddenAt(600), 0, 0).hidden, false);
    // A scrollbar can make the window taller than the page.
    assertEquals(scrolledTo(hiddenAt(600), 0, -15).hidden, false);
});

Deno.test("arriving at a scrolled page shows the button, and small moves leave it", () => {
    const arrived = shownAt(1000, FURTHEST);

    assertEquals(arrived.hidden, false);
    assertEquals(scroll(arrived, [1010, 1000, 1015]).hidden, false);
    assertEquals(scroll(arrived, [1016]).hidden, true);
});

Deno.test("arriving past the end of the page counts from the end", () => {
    assertEquals(shownAt(FURTHEST + 100, FURTHEST).position, FURTHEST);
    assertEquals(shownAt(-30, FURTHEST).position, 0);
});

Deno.test("fractional positions add up", () => {
    const almost = scroll(shownAt(100, FURTHEST), [105.4, 110.8, 115.9]);

    assertEquals(almost.hidden, false);
    assertEquals(scroll(almost, [116.2]).hidden, true);
});

Deno.test("one jump down hides the button at once, and one jump up shows it", () => {
    const jumped = hiddenAt(600);

    assertEquals(jumped.hidden, true);
    assertEquals(scroll(jumped, [300]).hidden, false);
});

Deno.test("an anchored move that is a fraction off isn't scrolling", () => {
    assertEquals(scrolledTo(shownAt(800, FURTHEST), 920.5, FURTHEST + 120).hidden, false);
});

Deno.test("scrolling right after the page grew by as much below the screen counts", () => {
    const grown = scrolledTo(shownAt(800, FURTHEST), 800, FURTHEST + 100);

    assertEquals(scrolledTo(grown, 900, FURTHEST + 100).hidden, true);
});
