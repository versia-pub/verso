import { assertEquals } from "@std/assert";
import type { EmojiSection, PickerEmoji } from "./emoji-catalog.ts";
import { pickerRows, searchRows } from "./picker-rows.ts";

const emoji = (code: string): PickerEmoji => ({ shortcode: code, label: code, text: code });
const section = (id: string, count: number): EmojiSection => ({
    id,
    label: id.toUpperCase(),
    emoji: Array.from({ length: count }, (_, index) => emoji(`${id}${index}`)),
});

Deno.test("each section is a heading and rows, the last one maybe short", () => {
    const { items, headings } = pickerRows([section("a", 5), section("b", 2)], 2);

    assertEquals(items.map(({ kind }) => kind), [
        "heading",
        "row",
        "row",
        "row",
        "heading",
        "row",
    ]);
    assertEquals(items[0], { kind: "heading", id: "a", label: "A" });
    assertEquals(items[3].kind === "row" && items[3].emoji.length, 1);
    assertEquals([...headings], [["a", 0], ["b", 4]]);
});

Deno.test("the keys are unique, including for sections with the same prefix", () => {
    const { items } = pickerRows([section("a", 4), section("a1", 4)], 2);
    const keys = items.flatMap((item) => item.kind === "row" ? [item.key] : []);

    assertEquals(new Set(keys).size, keys.length);
});

Deno.test("a section with no emoji is left out", () => {
    const { items, headings } = pickerRows([section("a", 0), section("b", 1)], 3);

    assertEquals(items.length, 2);
    assertEquals([...headings], [["b", 0]]);
});

Deno.test("columns below one or between whole numbers still make rows", () => {
    assertEquals(pickerRows([section("a", 3)], 0).items.length, 4);
    assertEquals(pickerRows([section("a", 3)], 1).items.length, 4);
    assertEquals(pickerRows([section("a", 3)], 2.9).items.length, 3);
});

Deno.test("search results are rows without headings", () => {
    const { items, headings } = searchRows(section("a", 3).emoji, 2);

    assertEquals(items.map(({ kind }) => kind), ["row", "row"]);
    assertEquals(headings.size, 0);
    assertEquals(items.map((item) => item.kind === "row" && item.key), ["search:0", "search:1"]);
    assertEquals(items.map((item) => item.kind === "row" && item.sectionId), ["search", "search"]);
    assertEquals(pickerRows([], 3).items, []);
});
