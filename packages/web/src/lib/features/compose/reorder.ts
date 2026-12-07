/**
 * Where a dragged tile belongs among the others, from where the pointer is.
 * @module
 */

/** A tile's box. */
export type Box = {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
};

/** A point, in the same space as the boxes. */
export type Point = { readonly x: number; readonly y: number };

const contains = (box: Box, { x, y }: Point): boolean =>
    x >= box.left && x < box.left + box.width && y >= box.top && y < box.top + box.height;

const distance = (box: Box, { x, y }: Point): number =>
    Math.hypot(box.left + box.width / 2 - x, box.top + box.height / 2 - y);

/** The index of the box `point` is in, or of the box with the nearest centre, or -1 for no boxes. */
export const targetIndex = (point: Point, boxes: readonly Box[]): number => {
    const inside = boxes.findIndex((box) => contains(box, point));
    if (inside !== -1) return inside;

    let nearest = -1;
    let best = Number.POSITIVE_INFINITY;
    boxes.forEach((box, index) => {
        const away = distance(box, point);
        if (away < best) {
            best = away;
            nearest = index;
        }
    });

    return nearest;
};

/** Whether the pointer has moved from `from` to `to` far enough to count as a drag. */
export const dragged = (from: Point, to: Point, threshold: number): boolean =>
    Math.hypot(to.x - from.x, to.y - from.y) >= threshold;

/**
 * How far a tile at `box` has to move for its `grab` point to be at `pointer`, without leaving an
 * area of `area` that starts at the origin.
 */
export const offsetWithin = (
    pointer: Point,
    grab: Point,
    box: Box,
    area: { readonly width: number; readonly height: number },
): Point => {
    const left = Math.max(Math.min(pointer.x - grab.x, area.width - box.width), 0);
    const top = Math.max(Math.min(pointer.y - grab.y, area.height - box.height), 0);

    return { x: left - box.left, y: top - box.top };
};
