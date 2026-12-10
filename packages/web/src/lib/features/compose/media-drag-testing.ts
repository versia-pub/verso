/**
 * Fakes for testing a `TileDrag` without a DOM: a list of tiles, the window, and the frames.
 * @module
 */
import type { TileDrag } from "./media-drag.svelte.ts";

type FakeNode = {
    dataset: Record<string, string>;
    parent?: FakeNode;
    closest: (selector: string) => FakeNode | null;
};

/** The `dataset` key of an attribute selector like `[data-media-id]`. */
const keyOf = (selector: string): string =>
    selector.slice(1, -1).replace(/^data-/, "").replace(
        /-(\w)/g,
        (_, letter: string) => letter.toUpperCase(),
    );

const node = (dataset: Record<string, string>, parent?: FakeNode): FakeNode => {
    const self: FakeNode = {
        dataset,
        parent,
        closest: (selector) => {
            const key = keyOf(selector);
            for (let at: FakeNode | undefined = self; at !== undefined; at = at.parent) {
                if (key in at.dataset) return at;
            }

            return null;
        },
    };

    return self;
};

/** Replaces the global `name` and returns what puts it back. */
const install = (name: string, value: unknown): () => void => {
    const before = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });

    return () => {
        if (before === undefined) Reflect.deleteProperty(globalThis, name);
        else Object.defineProperty(globalThis, name, before);
    };
};

/** Where and how a pointer goes down. Positions are in the space of the list. */
export type Down = {
    x?: number;
    y?: number;
    pointerId?: number;
    type?: string;
    button?: number;
    primary?: boolean;
    /** Press on an element inside the tile that has `data-no-drag`. */
    noDrag?: boolean;
};

/** Each tile is 100 wide and 100 high, in a row, in a list of 300 by 200. */
export const TILE = 100;

type TileDragClass = typeof TileDrag;

/** A `TileDrag` attached to a fake list of the tiles `ids`, with the clock and the frames in the test's hands. */
const build = (TileDrag: TileDragClass, ids: string[]) => {
    const frames: (() => void)[] = [];
    const captured = new Set<number>();
    const moves: [string, number][] = [];
    const drops: string[] = [];
    let blocked = false;

    const tiles = new Map(ids.map((id) => [
        id,
        Object.defineProperties(node({ mediaId: id }), {
            offsetLeft: { get: () => ids.indexOf(id) * TILE },
            offsetTop: { value: 0 },
            offsetWidth: { value: TILE },
            offsetHeight: { value: TILE },
        }),
    ]));
    const list = Object.assign(new EventTarget(), {
        clientLeft: 0,
        clientTop: 0,
        clientWidth: 3 * TILE,
        clientHeight: 2 * TILE,
        getBoundingClientRect: () => ({ left: 0, top: 0 }),
        querySelectorAll: () => ids.flatMap((id) => tiles.get(id) ?? []),
        hasPointerCapture: (pointerId: number) => captured.has(pointerId),
        setPointerCapture: (pointerId: number) => void captured.add(pointerId),
        releasePointerCapture: (pointerId: number) => void captured.delete(pointerId),
    });
    const window = new EventTarget();
    const restore = [
        install("window", window),
        install("requestAnimationFrame", (callback: FrameRequestCallback) => {
            frames.push(() => callback(0));

            return frames.length;
        }),
    ];

    const drag = new TileDrag({
        ids: () => [...ids],
        blocked: () => blocked,
        move: (id, to) => {
            moves.push([id, to]);
            ids.splice(ids.indexOf(id), 1);
            ids.splice(to, 0, id);
        },
        onDrop: (id) => drops.push(id),
    });
    let detach: (() => void) | undefined = drag.attach(list as unknown as HTMLElement);

    /** An event with `fields` as its own properties, which also covers the read-only `target`. */
    const pointer = (type: string, fields: Record<string, unknown>): Event => {
        const event = new Event(type, { cancelable: true });
        for (const [name, value] of Object.entries(fields)) {
            Object.defineProperty(event, name, { configurable: true, value });
        }

        return event;
    };
    /** Dispatches a cancelable event and tells whether it was prevented. */
    const prevented = (on: EventTarget, type: string): boolean => {
        const event = new Event(type, { cancelable: true });
        on.dispatchEvent(event);

        return event.defaultPrevented;
    };
    const flush = async (): Promise<void> => {
        for (let turn = 0; turn < 10; turn++) await Promise.resolve();
    };

    return {
        drag,
        /** The pointers the list has captured. */
        captured,
        /** The calls of `move`, which also reorders the tiles. */
        moves,
        drops,
        ids,
        block: (value: boolean): void => {
            blocked = value;
        },
        /** Takes the tile out of the list. */
        remove: (id: string): void => void ids.splice(ids.indexOf(id), 1),
        attach: (): void => {
            detach = drag.attach(list as unknown as HTMLElement);
        },
        detach: (): void => {
            detach?.();
            detach = undefined;
        },
        down: (id: string, init: Down = {}): void => {
            const tile = tiles.get(id);
            if (tile === undefined) throw new Error(`No tile ${id}`);

            list.dispatchEvent(pointer("pointerdown", {
                clientX: init.x ?? TILE / 2,
                clientY: init.y ?? TILE / 2,
                pointerId: init.pointerId ?? 1,
                pointerType: init.type ?? "mouse",
                button: init.button ?? 0,
                isPrimary: init.primary ?? true,
                target: init.noDrag === true ? node({ noDrag: "" }, tile) : tile,
            }));
        },
        move: (x: number, y: number, pointerId = 1): void => {
            window.dispatchEvent(pointer("pointermove", { clientX: x, clientY: y, pointerId }));
        },
        up: (pointerId = 1): void => {
            window.dispatchEvent(pointer("pointerup", { pointerId, isPrimary: pointerId === 1 }));
        },
        cancel: (pointerId = 1): void => {
            window.dispatchEvent(
                pointer("pointercancel", { pointerId, isPrimary: pointerId === 1 }),
            );
        },
        /** Presses a key, and tells whether the event was prevented and stopped. */
        key: (key: string): { prevented: boolean; stopped: boolean } => {
            let stopped = false;
            const event = pointer("keydown", { key, stopPropagation: () => (stopped = true) });
            window.dispatchEvent(event);

            return { prevented: event.defaultPrevented, stopped };
        },
        /** Whether a click on the list is prevented. */
        click: (): boolean => prevented(list, "click"),
        contextmenu: (): boolean => prevented(list, "contextmenu"),
        touchmove: (): boolean => prevented(list, "touchmove"),
        selectstart: (): boolean => prevented(window, "selectstart"),
        /** Lets the awaits of the drag go on. */
        flush,
        /** Draws the frames asked for so far, and lets the awaits go on. */
        frame: async (): Promise<void> => {
            frames.splice(0).forEach((draw) => draw());
            await flush();
        },
        [Symbol.dispose]: (): void => {
            detach?.();
            restore.forEach((undo) => undo());
        },
    };
};

export type Rig = ReturnType<typeof build>;

/** A rig of the class `TileDrag`, compiled by the test, with the tiles `ids`, or a, b and c. */
export const rigOf = (TileDrag: TileDragClass, ids: string[] = ["a", "b", "c"]): Rig =>
    build(TileDrag, ids);

/** Presses tile a with the mouse and moves past the threshold, so it is being dragged. */
export const grab = (r: Rig, init: Down = {}): void => {
    r.down("a", init);
    r.move(60, 50, init.pointerId);
};

/** Takes the dragged tile through the two frames of being put back. */
export const putBack = async (r: Rig): Promise<void> => {
    await r.flush();
    await r.frame();
    await r.frame();
};
