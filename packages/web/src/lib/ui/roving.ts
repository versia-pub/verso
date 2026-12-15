/**
 * The arrow-key movement through a set of items.
 * @module
 */

/** Which arrow keys move through a set, by the way the set is laid out. */
export type Orientation = "horizontal" | "vertical";

const KEYS = {
    horizontal: { previous: "ArrowLeft", next: "ArrowRight" },
    vertical: { previous: "ArrowUp", next: "ArrowDown" },
} as const;

/**
 * The index a key moves to, wrapping at the ends, or `undefined` for any other key or an empty set.
 * `current` is -1 when focus is on none of the items: the previous key then goes to the last item
 * and the next key to the first.
 */
export const nextIndex = (
    current: number,
    count: number,
    key: string,
    orientation: Orientation,
): number | undefined => {
    if (count <= 0) return undefined;
    if (key === KEYS[orientation].next) return (current + 1) % count;
    if (key === KEYS[orientation].previous) {
        return current < 0 ? count - 1 : (current - 1 + count) % count;
    }
    if (key === "Home") return 0;
    if (key === "End") return count - 1;

    return undefined;
};
