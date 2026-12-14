/**
 * The index of the item a key moves focus to, wrapping at the ends, or `undefined` for any other
 * key or no items. `current` is -1 when focus is on none of them.
 */
export const menuIndex = (current: number, count: number, key: string): number | undefined => {
    if (count <= 0) return undefined;
    if (key === "Home") return 0;
    if (key === "End") return count - 1;
    if (key === "ArrowDown") return (current + 1) % count;
    if (key === "ArrowUp") return current < 0 ? count - 1 : (current - 1 + count) % count;

    return undefined;
};
