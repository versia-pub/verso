import { assertEquals, assertNotStrictEquals, assertStrictEquals } from "@std/assert";
import { importRunes } from "../testing/runes.ts";
import { coalesced, heightsOf, overlaps, reach } from "./feed-window.ts";

const { WindowedRow } = await importRunes<typeof import("./feed-window.svelte.ts")>(
    import.meta.resolve("./feed-window.svelte.ts"),
);

Deno.test("a row shows its content until its height is known, and then starts as an empty box", () => {
    const heights = new Map([["known", 80]]);

    const unknown = new WindowedRow("new", () => heights);
    const known = new WindowedRow("known", () => heights);

    assertEquals([unknown.shown, unknown.height], [true, undefined]);
    assertEquals([known.shown, known.height], [false, 80]);
});

Deno.test("the reach of a view is the view and as much again above and below", () => {
    assertEquals(reach({ top: 100, bottom: 600 }), { top: -400, bottom: 1100 });
});

Deno.test("a row overlaps a range it shares height with, and not one it only touches", () => {
    const range = { top: 100, bottom: 200 };

    assertEquals(overlaps({ top: 150, bottom: 160 }, range), true);
    assertEquals(overlaps({ top: 50, bottom: 101 }, range), true);
    assertEquals(overlaps({ top: 199, bottom: 400 }, range), true);
    assertEquals(overlaps({ top: 0, bottom: 100 }, range), false);
    assertEquals(overlaps({ top: 200, bottom: 300 }, range), false);
});

Deno.test("a row with no height inside the range overlaps it", () => {
    assertEquals(overlaps({ top: 150, bottom: 150 }, { top: 100, bottom: 200 }), true);
});

Deno.test("the heights of a feed are kept for it, and not shared with another feed", () => {
    const feed = {};
    heightsOf(feed).set("1", 120);

    assertEquals(heightsOf(feed).get("1"), 120);
    assertStrictEquals(heightsOf(feed), heightsOf(feed));
    assertNotStrictEquals(heightsOf({}), heightsOf(feed));
});

Deno.test("many calls before the schedule fires run once, and a later call runs again", () => {
    const queue: (() => void)[] = [];
    let runs = 0;
    const run = coalesced(() => runs++, (callback) => queue.push(callback));

    run();
    run();
    run();

    assertEquals([runs, queue.length], [0, 1]);

    queue.shift()?.();
    run();

    assertEquals([runs, queue.length], [1, 1]);
});
