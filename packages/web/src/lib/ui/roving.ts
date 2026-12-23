/**
 * The arrow-key movement through a set of items.
 * @module
 */

import type { Attachment } from "svelte/attachments";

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

const SWAPPED: Record<string, string> = { ArrowLeft: "ArrowRight", ArrowRight: "ArrowLeft" };

/**
 * Moves focus among the `selector` matches inside an element with the arrow, home and end keys.
 * `onMove` is called with the item focused.
 */
export const rove = (
    selector: string,
    orientation: Orientation,
    onMove?: (item: HTMLElement) => void,
): Attachment<HTMLElement> =>
(container) => {
    const onkeydown = (event: KeyboardEvent): void => {
        if (
            event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
            event.shiftKey
        ) {
            return;
        }

        const items = [...container.querySelectorAll<HTMLElement>(selector)];
        const current = items.findIndex((item) => item === event.target);
        // A click on a menu's padding focuses the menu itself.
        if (current === -1 && event.target !== container) return;

        const mirrored = getComputedStyle(container).direction === "rtl";
        const key = mirrored ? SWAPPED[event.key] ?? event.key : event.key;
        const next = nextIndex(current, items.length, key, orientation);
        if (next === undefined) return;

        event.preventDefault();
        items[next].focus();
        onMove?.(items[next]);
    };

    container.addEventListener("keydown", onkeydown);

    return () => container.removeEventListener("keydown", onkeydown);
};
