import { assertEquals } from "@std/assert";
import { cellId, gridMap, moveInGrid, movesGrid, sectionAt } from "./picker-nav.ts";
import type { PickerItem } from "./picker-rows.ts";

const cell = { shortcode: "a", label: "a", text: "a" };
const items: PickerItem[] = [
    { kind: "heading", id: "one", label: "One" },
    { kind: "row", key: "one:0", sectionId: "one", emoji: [cell, cell, cell] },
    { kind: "row", key: "one:1", sectionId: "one", emoji: [cell] },
    { kind: "heading", id: "two", label: "Two" },
    { kind: "row", key: "two:0", sectionId: "two", emoji: [cell, cell] },
];

Deno.test("only the rows with emoji are in the grid, with where they are among the items", () => {
    assertEquals(gridMap(items), { lengths: [3, 1, 2], items: [1, 2, 4] });
    assertEquals(gridMap([]), { lengths: [], items: [] });
});

Deno.test("an item belongs to the section of its heading or row", () => {
    assertEquals(sectionAt(items, 0), "one");
    assertEquals(sectionAt(items, 2), "one");
    assertEquals(sectionAt(items, 3), "two");
    assertEquals(sectionAt(items, 4), "two");
});

Deno.test("an index past either end is clamped, and no items belong to no section", () => {
    assertEquals(sectionAt(items, 99), "two");
    assertEquals(sectionAt(items, -1), "one");
    assertEquals(sectionAt([], 0), undefined);
});

Deno.test("a single section has one heading and its rows", () => {
    const single = items.slice(0, 3);

    assertEquals(gridMap(single), { lengths: [3, 1], items: [1, 2] });
    assertEquals(sectionAt(single, 0), "one");
    assertEquals(sectionAt(single, 99), "one");
});

Deno.test("a heading that is the last item still belongs to its own section", () => {
    const trailing = items.slice(0, 4);

    assertEquals(sectionAt(trailing, 3), "two");
    assertEquals(sectionAt(trailing, 99), "two");
    assertEquals(gridMap(trailing), { lengths: [3, 1], items: [1, 2] });
});

Deno.test("a last row with fewer emoji is a row of its own length that down can't pass", () => {
    const { lengths } = gridMap(items);

    assertEquals(lengths.at(-1), 2);
    assertEquals(moveInGrid(lengths, { row: 0, col: 2 }, "ArrowDown"), { row: 1, col: 0 });
    assertEquals(moveInGrid(lengths, { row: 2, col: 1 }, "ArrowDown"), undefined);
    assertEquals(moveInGrid(lengths, { row: 1, col: 0 }, "ArrowDown"), { row: 2, col: 0 });
});

Deno.test("a cell's id has its row and column", () => {
    assertEquals(cellId("p", "one:1", 2), "p-one:1-2");
});

Deno.test("up and down always move through the grid", () => {
    const field = { value: "smile", selectionStart: 2, selectionEnd: 2 };

    assertEquals(movesGrid("ArrowDown", field), true);
    assertEquals(movesGrid("ArrowUp", field), true);
});

Deno.test("left and right move through the grid only where the caret can't move", () => {
    const text = (start: number, end = start) => ({
        value: "smile",
        selectionStart: start,
        selectionEnd: end,
    });

    assertEquals(movesGrid("ArrowLeft", text(0)), true);
    assertEquals(movesGrid("ArrowLeft", text(2)), false);
    assertEquals(movesGrid("ArrowRight", text(5)), true);
    assertEquals(movesGrid("ArrowRight", text(2)), false);
    assertEquals(movesGrid("ArrowRight", text(0, 5)), false);
    assertEquals(movesGrid("ArrowLeft", { value: "", selectionStart: 0, selectionEnd: 0 }), true);
});

Deno.test("a selected range at the start of the field doesn't move the grid", () => {
    const field = { value: "smile", selectionStart: 0, selectionEnd: 3 };

    assertEquals(movesGrid("ArrowLeft", field), false);
});

Deno.test("home and end move through the grid only for an empty field", () => {
    assertEquals(movesGrid("Home", { value: "", selectionStart: 0, selectionEnd: 0 }), true);
    assertEquals(movesGrid("End", { value: "a", selectionStart: 1, selectionEnd: 1 }), false);
    assertEquals(movesGrid("a", { value: "", selectionStart: 0, selectionEnd: 0 }), false);
});

Deno.test("a field with no selection reported moves nothing sideways", () => {
    const field = { value: "", selectionStart: null, selectionEnd: null };

    assertEquals(movesGrid("ArrowLeft", field), false);
    assertEquals(movesGrid("ArrowRight", field), false);
    assertEquals(movesGrid("ArrowDown", field), true);
});

Deno.test("a grid moves left and right through the cells and wraps onto the next row", () => {
    const rows = [3, 3, 2];

    assertEquals(moveInGrid(rows, { row: 0, col: 0 }, "ArrowRight"), { row: 0, col: 1 });
    assertEquals(moveInGrid(rows, { row: 0, col: 2 }, "ArrowRight"), { row: 1, col: 0 });
    assertEquals(moveInGrid(rows, { row: 1, col: 0 }, "ArrowLeft"), { row: 0, col: 2 });
    assertEquals(moveInGrid(rows, { row: 1, col: 2 }, "ArrowRight"), { row: 2, col: 0 });
});

Deno.test("a grid stops at the first and last cell", () => {
    const rows = [3, 2];

    assertEquals(moveInGrid(rows, { row: 0, col: 0 }, "ArrowLeft"), undefined);
    assertEquals(moveInGrid(rows, { row: 1, col: 1 }, "ArrowRight"), undefined);
    assertEquals(moveInGrid(rows, { row: 0, col: 1 }, "ArrowUp"), undefined);
    assertEquals(moveInGrid(rows, { row: 1, col: 0 }, "ArrowDown"), undefined);
});

Deno.test("a grid keeps the column up and down, as far as a short row reaches", () => {
    const rows = [4, 1, 4];

    assertEquals(moveInGrid(rows, { row: 0, col: 3 }, "ArrowDown"), { row: 1, col: 0 });
    assertEquals(moveInGrid(rows, { row: 1, col: 0 }, "ArrowDown"), { row: 2, col: 0 });
    assertEquals(moveInGrid(rows, { row: 2, col: 3 }, "ArrowUp"), { row: 1, col: 0 });
});

Deno.test("a grid takes home and end to the row's ends", () => {
    const rows = [4, 2];

    assertEquals(moveInGrid(rows, { row: 0, col: 2 }, "Home"), { row: 0, col: 0 });
    assertEquals(moveInGrid(rows, { row: 1, col: 0 }, "End"), { row: 1, col: 1 });
});

Deno.test("a grid ignores other keys and an empty grid", () => {
    assertEquals(moveInGrid([3], { row: 0, col: 0 }, "a"), undefined);
    assertEquals(moveInGrid([], { row: 0, col: 0 }, "ArrowRight"), undefined);
    assertEquals(moveInGrid([], { row: 0, col: 0 }, "Home"), undefined);
});

Deno.test("a grid skips a row with no cells", () => {
    const rows = [2, 0, 2];

    assertEquals(moveInGrid(rows, { row: 0, col: 1 }, "ArrowRight"), { row: 2, col: 0 });
    assertEquals(moveInGrid(rows, { row: 2, col: 0 }, "ArrowUp"), { row: 0, col: 0 });
});
