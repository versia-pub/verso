/**
 * How the keyboard and the scroll position map onto the emoji picker's rows.
 * @module
 */
import type { PickerItem } from "./picker-rows.ts";

/** The rows that hold emoji: how many each has, and where each is among the items. */
export type GridMap = {
    readonly lengths: readonly number[];
    readonly items: readonly number[];
};

/** The emoji rows among `items`, which is what `moveInGrid` walks. */
export const gridMap = (items: readonly PickerItem[]): GridMap => {
    const lengths: number[] = [];
    const indexes: number[] = [];

    items.forEach((item, index) => {
        if (item.kind !== "row") return;

        lengths.push(item.emoji.length);
        indexes.push(index);
    });

    return { lengths, items: indexes };
};

/** The id of the section the item at `index` belongs to. */
export const sectionAt = (items: readonly PickerItem[], index: number): string | undefined => {
    const item = items[Math.min(Math.max(index, 0), items.length - 1)];
    if (item === undefined) return undefined;

    return item.kind === "heading" ? item.id : item.sectionId;
};

/** The id of the cell at `col` of the row with `rowKey`. */
export const cellId = (prefix: string, rowKey: string, col: number): string =>
    `${prefix}-${rowKey}-${col}`;

type Field = {
    readonly value: string;
    readonly selectionStart: number | null;
    readonly selectionEnd: number | null;
};

/**
 * Whether `key` in the search field moves through the grid, not the caret. Up and down always do;
 * left and right only where the caret can't move that way, and home and end only for an empty
 * field.
 */
export const movesGrid = (key: string, { value, selectionStart, selectionEnd }: Field): boolean => {
    if (key === "ArrowUp" || key === "ArrowDown") return true;
    if (key === "Home" || key === "End") return value === "";
    if (selectionStart !== selectionEnd) return false;
    if (key === "ArrowLeft") return selectionStart === 0;
    if (key === "ArrowRight") return selectionStart === value.length;

    return false;
};

/** A position in a grid of rows. */
type Cell = { row: number; col: number };

/** The nearest row from `row` in the direction of `step` that has emoji, if any. */
const filledRow = (lengths: readonly number[], row: number, step: 1 | -1): number | undefined => {
    for (let at = row; at >= 0 && at < lengths.length; at += step) {
        if (lengths[at] > 0) return at;
    }

    return undefined;
};

/**
 * The cell a key moves to in a grid whose rows are `rowLengths` long, or `undefined` at an edge,
 * for another key or an empty grid. Left and right wrap onto the next row; up and down keep the
 * column as far as the row reaches.
 */
export const moveInGrid = (
    rowLengths: readonly number[],
    at: Cell,
    key: string,
): Cell | undefined => {
    if (key === "Home" || key === "End") {
        const length = rowLengths[at.row] ?? 0;
        if (length === 0) return undefined;

        return { row: at.row, col: key === "Home" ? 0 : length - 1 };
    }

    if (key === "ArrowLeft" || key === "ArrowRight") {
        const step = key === "ArrowRight" ? 1 : -1;
        const col = at.col + step;
        if (col >= 0 && col < (rowLengths[at.row] ?? 0)) return { row: at.row, col };

        const row = filledRow(rowLengths, at.row + step, step);
        if (row === undefined) return undefined;

        return { row, col: step === 1 ? 0 : rowLengths[row] - 1 };
    }

    if (key === "ArrowUp" || key === "ArrowDown") {
        const step = key === "ArrowDown" ? 1 : -1;
        const row = filledRow(rowLengths, at.row + step, step);
        if (row === undefined) return undefined;

        return { row, col: Math.min(at.col, rowLengths[row] - 1) };
    }

    return undefined;
};
