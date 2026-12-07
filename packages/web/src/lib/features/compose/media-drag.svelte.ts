/**
 * Dragging the tiles of a media list into a new order, with a mouse, a pen or a finger.
 * @module
 */
import { tick } from "svelte";
import {
    boxOf,
    frame,
    HOLD_MS,
    pointIn,
    SETTLE_MS,
    THRESHOLD,
    tilesIn,
} from "./media-drag-geometry.ts";
import { listen } from "./media-drag-listeners.ts";
import type { Options, Press } from "./media-drag-types.ts";
import { dragged, offsetWithin, type Point, targetIndex } from "./reorder.ts";

/**
 * Tracks one drag over a list whose tiles are the elements with a `data-media-id`, and reorders
 * the list live as the pointer crosses the other tiles. Elements with `data-no-drag` don't start one.
 */
export class TileDrag {
    /** The id of the tile being dragged. */
    id = $state<string | null>(null);
    /** The id of the tile that is settling into its place after a drag. */
    settling = $state<string | null>(null);
    /** How far the dragged tile is from its place in the list, in pixels. */
    x = $state(0);
    y = $state(0);

    #options: Options;
    #list: HTMLElement | undefined;
    #press: Press | null = null;
    #last: Point = { x: 0, y: 0 };
    /** The ids in the order they had when the drag began. */
    #order: readonly string[] = [];
    #suppressClick = false;
    /** Whether the pointer that ended a drag is still down, so its click is still to come. */
    #swallowUp = false;
    #puttingBack = false;
    #timers = new Set<ReturnType<typeof setTimeout>>();

    constructor(options: Options) {
        this.#options = options;
    }

    /** Starts listening on the list. Use it as `{@attach drag.attach}`. */
    attach = (list: HTMLElement): () => void => {
        this.#list = list;
        const stop = listen(list, {
            down: (event) => this.#down(event),
            move: (event) => this.#move(event),
            up: (event) => {
                this.#endSwallow();
                this.#up(event);
            },
            cancel: (event) => {
                this.#endSwallow();
                this.#cancelled(event);
            },
            key: (event) => this.#key(event),
            dragging: () => this.id !== null,
            touching: () => this.#press?.type === "touch",
            swallowing: () => this.#suppressClick,
        });

        return () => {
            stop();
            this.#release();
            for (const timer of this.#timers) clearTimeout(timer);

            this.#timers.clear();
            this.#suppressClick = false;
            this.#swallowUp = false;
            this.#puttingBack = false;
            this.#list = undefined;
            this.id = null;
            this.settling = null;
            this.x = 0;
            this.y = 0;
        };
    };

    #later(run: () => void, ms: number): ReturnType<typeof setTimeout> {
        const timer = setTimeout(() => {
            this.#timers.delete(timer);
            run();
        }, ms);
        this.#timers.add(timer);

        return timer;
    }

    /** Called when a pointer goes up: the click it makes comes before the next task. */
    #endSwallow(): void {
        if (!this.#swallowUp) return;

        this.#swallowUp = false;
        this.#later(() => (this.#suppressClick = false), 0);
    }

    #down(event: PointerEvent): void {
        this.#suppressClick = false;
        this.#swallowUp = false;

        const target = event.target as Element;
        const tile = target.closest<HTMLElement>("[data-media-id]");
        if (
            tile === null || event.button !== 0 || !event.isPrimary || this.#options.blocked() ||
            this.#press !== null || target.closest("[data-no-drag]") !== null
        ) return;

        const start = pointIn(this.#list, event);
        const box = boxOf(tile);
        const press: Press = {
            id: tile.dataset.mediaId ?? "",
            pointerId: event.pointerId,
            type: event.pointerType,
            start,
            grab: { x: start.x - box.left, y: start.y - box.top },
        };

        this.#press = press;
        this.#last = start;
        if (press.type === "touch") press.hold = this.#later(() => this.#begin(), HOLD_MS);
    }

    #move(event: PointerEvent): void {
        const press = this.#press;
        if (press === null || this.#puttingBack || event.pointerId !== press.pointerId) return;

        const point = pointIn(this.#list, event);
        this.#last = point;
        if (this.id === null) {
            if (!dragged(press.start, point, THRESHOLD)) return;

            // A finger that moves before the hold is over is scrolling.
            if (press.type === "touch") {
                this.#clearPress();

                return;
            }

            this.#begin();
        }

        void this.#follow();
    }

    #begin(): void {
        const press = this.#press;
        if (press === null || this.#options.blocked()) {
            this.#clearPress();

            return;
        }

        this.#clearHold();
        this.#order = this.#options.ids();
        this.id = press.id;
        this.#list?.setPointerCapture(press.pointerId);
        void this.#follow();
    }

    /** Moves the dragged tile to the pointer, and the list around it when it is over another tile. */
    async #follow(): Promise<void> {
        const id = this.id;
        if (id === null) return;

        const tiles = tilesIn(this.#list);
        const current = tiles.findIndex((tile) => tile.dataset.mediaId === id);
        // The tile was removed from under the pointer.
        if (current === -1) {
            this.#land();

            return;
        }

        const to = targetIndex(this.#last, tiles.map(boxOf));
        if (to !== -1 && to !== current) {
            this.#options.move(id, to);
            await tick();
        }

        this.#place();
    }

    /** Sets where the dragged tile is from where it lies in the list now. */
    #place(): void {
        const press = this.#press;
        const tile = tilesIn(this.#list).find((candidate) => candidate.dataset.mediaId === this.id);
        if (press === null || tile === undefined) return;

        // Kept inside the list, since a tile past its edge would make the page around it scroll.
        const box = boxOf(tile);
        const offset = offsetWithin(
            this.#last,
            press.grab,
            box,
            { width: this.#list?.clientWidth ?? 0, height: this.#list?.clientHeight ?? 0 },
        );
        this.x = offset.x;
        this.y = offset.y;
    }

    #up(event: PointerEvent): void {
        if (
            this.#press === null || this.#puttingBack || event.pointerId !== this.#press.pointerId
        ) return;

        if (this.id === null) {
            this.#clearPress();

            return;
        }

        const id = this.id;

        this.#land();
        // The click that ends the drag lands on the list, where it must not open the tile.
        this.#suppressClick = true;
        this.#later(() => (this.#suppressClick = false), 0);
        this.#options.onDrop?.(id);
    }

    #cancelled(event: PointerEvent): void {
        if (
            this.#press === null || this.#puttingBack || event.pointerId !== this.#press.pointerId
        ) return;

        if (this.id !== null) void this.#putBack();
        else this.#clearPress();
    }

    #key(event: KeyboardEvent): void {
        if (event.key !== "Escape" || this.id === null || this.#puttingBack) return;

        event.preventDefault();
        event.stopPropagation();
        void this.#putBack();
    }

    /** Lets go of the tile in the place it is in. */
    #land(): void {
        const id = this.id;

        this.#release();
        this.x = 0;
        this.y = 0;
        this.id = null;
        this.settling = id;
        this.#later(() => (this.settling = null), SETTLE_MS);
    }

    /** Takes the tile back to where it was before the drag. */
    async #putBack(): Promise<void> {
        const id = this.id;
        if (id === null) return;

        this.#puttingBack = true;
        // The pointer is usually still down, and its click mustn't open the tile.
        this.#suppressClick = true;
        this.#swallowUp = true;

        const present = new Set(this.#options.ids());
        if (present.has(id)) {
            this.#options.move(id, this.#order.filter((other) => present.has(other)).indexOf(id));
            await tick();
            this.#place();
            // The tile has to be drawn where it is before it can slide from there.
            await frame();
            await frame();
        }

        // The list was torn down meanwhile.
        if (this.id === id) this.#land();
        this.#puttingBack = false;
    }

    #release(): void {
        const press = this.#press;
        this.#clearPress();
        if (press !== null && this.#list?.hasPointerCapture(press.pointerId)) {
            this.#list.releasePointerCapture(press.pointerId);
        }
    }

    #clearHold(): void {
        clearTimeout(this.#press?.hold);
    }

    #clearPress(): void {
        this.#clearHold();
        this.#press = null;
    }
}
