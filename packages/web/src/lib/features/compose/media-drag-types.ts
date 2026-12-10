/**
 * The options and the phases of a media list's tile drag.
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

/** Where a drag is: waiting for a press, pressed, dragging a tile, or putting it back. */
export type Phase =
    | { name: "idle" }
    | { name: "pressed"; press: Press }
    | {
        name: "dragging";
        press: Press;
        /** The ids in the order they had when the drag began. */
        order: readonly string[];
    }
    | { name: "returning"; press: Press };
