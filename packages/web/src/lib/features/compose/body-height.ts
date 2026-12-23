/**
 * The height rules of the composer body's resizer: the range it keeps to and what a key does.
 * @module
 */

/** The heights the body takes, in px. A `max` below `min` leaves only `min`. */
export type HeightRange = {
    readonly min: number;
    readonly max: number;
};

/** How far an arrow key moves the body's bottom edge, in px. */
const step = 24;

/** The whole height of the range nearest to `height`. */
export const clampHeight = (height: number, { min, max }: HeightRange): number =>
    Math.max(min, Math.min(max, Math.round(height)));

/** What `key` makes of `height`: a new one, `"auto"`, or `undefined` for a key it leaves alone. */
export const heightForKey = (
    key: string,
    height: number,
    range: HeightRange,
): number | "auto" | undefined => {
    switch (key) {
        case "ArrowDown":
            return clampHeight(height + step, range);
        case "ArrowUp":
            return clampHeight(height - step, range);
        case "Home":
            return range.min;
        case "End":
            return clampHeight(range.max, range);
        case "Enter":
            return "auto";
        default:
            return undefined;
    }
};
