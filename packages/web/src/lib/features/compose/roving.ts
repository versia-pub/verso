/** Which arrow keys move through a set, by the way the set is laid out. */
export type Orientation = "horizontal" | "vertical";

const KEYS = {
    horizontal: { previous: "ArrowLeft", next: "ArrowRight" },
    vertical: { previous: "ArrowUp", next: "ArrowDown" },
} as const;

/**
 * The index a key moves to, wrapping at the ends, or `undefined` for any other key or an empty set.
 */
export const nextIndex = (
    current: number,
    count: number,
    key: string,
    orientation: Orientation,
): number | undefined => {
    if (count <= 0) return undefined;
    if (key === KEYS[orientation].next) return (current + 1) % count;
    if (key === KEYS[orientation].previous) return (current - 1 + count) % count;
    if (key === "Home") return 0;
    if (key === "End") return count - 1;

    return undefined;
};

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
