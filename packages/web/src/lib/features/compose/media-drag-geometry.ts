/**
 * The numbers and DOM measurements behind dragging the tiles of a media list.
 * @module
 */
import type { Box, Point } from "./reorder.ts";

/** How far the pointer moves before a mouse or pen press is a drag, in pixels. */
export const THRESHOLD = 6;
/** How long a finger rests on a tile before it is a drag, so scrolling still works. */
export const HOLD_MS = 300;
/** Matches --duration-spring in tokens.css. */
export const SETTLE_MS = 350;

/** Resolves on the next frame that is drawn. */
export const frame = (): Promise<void> =>
    new Promise((resolve) => requestAnimationFrame(() => resolve()));

/** Where `event` is, in the space of `list`'s padding box. */
export const pointIn = (list: HTMLElement | undefined, event: PointerEvent): Point => {
    const rect = list?.getBoundingClientRect();

    return {
        x: event.clientX - (rect?.left ?? 0) - (list?.clientLeft ?? 0),
        y: event.clientY - (rect?.top ?? 0) - (list?.clientTop ?? 0),
    };
};

/** The tiles of `list`, the elements with a `data-media-id`, in order. A fading one isn't. */
export const tilesIn = (list: HTMLElement | undefined): HTMLElement[] => [
    ...list?.querySelectorAll<HTMLElement>("[data-media-id]:not([inert])") ?? [],
];

/** Where `tile` lies in its list, ignoring any transform on it. */
export const boxOf = (tile: HTMLElement): Box => ({
    left: tile.offsetLeft,
    top: tile.offsetTop,
    width: tile.offsetWidth,
    height: tile.offsetHeight,
});
