import { assertEquals } from "@std/assert";
import { moveInGrid, nextIndex } from "./roving.ts";

Deno.test("the next key moves forward and wraps past the end", () => {
    assertEquals(nextIndex(1, 4, "ArrowRight", "horizontal"), 2);
    assertEquals(nextIndex(3, 4, "ArrowRight", "horizontal"), 0);
});

Deno.test("the previous key moves back and wraps past the start", () => {
    assertEquals(nextIndex(2, 4, "ArrowLeft", "horizontal"), 1);
    assertEquals(nextIndex(0, 4, "ArrowLeft", "horizontal"), 3);
});

Deno.test("a vertical set moves with up and down, not left and right", () => {
    assertEquals(nextIndex(0, 3, "ArrowDown", "vertical"), 1);
    assertEquals(nextIndex(0, 3, "ArrowUp", "vertical"), 2);
    assertEquals(nextIndex(0, 3, "ArrowRight", "vertical"), undefined);
});

Deno.test("a horizontal set ignores up and down", () => {
    assertEquals(nextIndex(0, 3, "ArrowDown", "horizontal"), undefined);
});

Deno.test("home and end go to the first and last", () => {
    assertEquals(nextIndex(2, 5, "Home", "vertical"), 0);
    assertEquals(nextIndex(2, 5, "End", "horizontal"), 4);
});

Deno.test("an empty set and other keys move nowhere", () => {
    assertEquals(nextIndex(0, 0, "ArrowDown", "vertical"), undefined);
    assertEquals(nextIndex(0, 3, "a", "vertical"), undefined);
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
