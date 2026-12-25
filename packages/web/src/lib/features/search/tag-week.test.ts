import { assertEquals } from "@std/assert";
import type { Tag } from "../../api/mod.ts";
import { peakOf, usesOf, usesText, weekOf } from "./tag-week.ts";

/** A tag used `uses` times on each day, today first. */
const tagOf = (...uses: string[]): Pick<Tag, "history"> => ({
    history: uses.map((count, day) => ({ day: `${day}`, uses: count, accounts: "1" })),
});

Deno.test("the uses of a tag are summed, with what isn't a number as none", () => {
    assertEquals(usesOf(tagOf("3", "nope", "4")), 7);
    assertEquals(usesOf(tagOf()), 0);
});

Deno.test("a week is seven days, oldest first, with missing days as none", () => {
    assertEquals(weekOf(tagOf("7", "6", "5", "4", "3", "2", "1")), [1, 2, 3, 4, 5, 6, 7]);
    assertEquals(weekOf(tagOf("2", "x")), [0, 0, 0, 0, 0, 0, 2]);
});

Deno.test("the peak is the busiest day of any tag, and at least 1", () => {
    assertEquals(peakOf([tagOf("2", "9"), tagOf("4")]), 9);
    assertEquals(peakOf([tagOf("0")]), 1);
    assertEquals(peakOf([]), 1);
});

Deno.test("a tag's uses are said with one post, several or none", () => {
    assertEquals(usesText(tagOf("0", "0")), "No posts in the past 7 days");
    assertEquals(usesText(tagOf("1")), "1 post in the past 7 days");
    assertEquals(usesText(tagOf("40", "8")), "48 posts in the past 7 days");
});
