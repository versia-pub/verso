/**
 * The keyboard movement of a row of tabs.
 * @module
 */

/** The index a key moves to from `index` among `count` tabs, wrapping, or undefined for any other key. */
export const nextTab = (index: number, count: number, key: string): number | undefined => {
    switch (key) {
        case "ArrowRight":
            return (index + 1) % count;
        case "ArrowLeft":
            return (index - 1 + count) % count;
        case "Home":
            return 0;
        case "End":
            return count - 1;
        default:
            return undefined;
    }
};
