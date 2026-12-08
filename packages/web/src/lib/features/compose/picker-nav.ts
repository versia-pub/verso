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
