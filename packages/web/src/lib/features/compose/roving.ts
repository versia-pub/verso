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
