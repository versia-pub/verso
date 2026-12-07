/**
 * The options and the press state of a media list's tile drag.
 * @module
 */
import type { Point } from "./reorder.ts";

export type Options = {
    /** The ids of the tiles that can be dragged, in order. */
    ids: () => readonly string[];
    /** Whether dragging is off, like while the post is being sent. */
    blocked: () => boolean;
    /** Puts the tile `id` at index `to`. */
    move: (id: string, to: number) => void;
    /** Called when the tile `id` is let go of where the viewer dropped it. */
    onDrop?: (id: string) => void;
};

export type Press = {
    id: string;
    pointerId: number;
    type: string;
    /** Where the pointer went down, in the space of the list. */
    start: Point;
    /** Where the pointer is on the tile, from its layout position. */
    grab: Point;
    hold?: ReturnType<typeof setTimeout>;
};
