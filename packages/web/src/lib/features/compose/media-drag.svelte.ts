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
import type { Options, Phase, Press } from "./media-drag-types.ts";
import { dragged, offsetWithin, type Point, targetIndex } from "./reorder.ts";

/** Swallowing clicks on the list: not at all, until the pointer goes up, or until its click is over. */
type Swallow = "off" | "until-up" | "until-click";

const idle: Phase = { name: "idle" };

/**
 * Tracks one drag over a list whose tiles are the elements with a `data-media-id`, and reorders
 * the list live as the pointer crosses the other tiles. Elements with `data-no-drag` don't start one.
 */
export class TileDrag {
    /** The id of the tile that is settling into its place after a drag. */
    settling = $state<string | null>(null);
    /** How far the dragged tile is from its place in the list, in pixels. */
    x = $state(0);
    y = $state(0);

    #options: Options;
    #list: HTMLElement | undefined;
    #phase = $state.raw<Phase>(idle);
    #last: Point = { x: 0, y: 0 };
    #swallow: Swallow = "off";
    #timers = new Set<ReturnType<typeof setTimeout>>();

    constructor(options: Options) {
        this.#options = options;
    }

    /** The id of the tile being dragged, also while it is put back. */
    get id(): string | null {
        return this.#phase.name === "dragging" || this.#phase.name === "returning"
            ? this.#phase.press.id
            : null;
    }

    /** Starts listening on the list. Use it as `{@attach drag.attach}`. */
    attach = (list: HTMLElement): () => void => {
        this.#list = list;
        const stop = listen(list, {
            down: (event) => this.#down(event),
            move: (event) => this.#move(event),
            up: (event) => {
                this.#endSwallow(event);
                this.#up(event);
            },
            cancel: (event) => {
                this.#endSwallow(event);
                this.#cancelled(event);
            },
            key: (event) => this.#key(event),
            dragging: () => this.id !== null,
            touching: () => this.#press?.type === "touch",
            swallowing: () => this.#swallow !== "off",
        });

        return () => {
            stop();
            this.#release();
            for (const timer of this.#timers) clearTimeout(timer);

            this.#timers.clear();
            this.#swallow = "off";
            this.#list = undefined;
            this.settling = null;
            this.x = 0;
            this.y = 0;
        };
    };

    get #press(): Press | null {
        return this.#phase.name === "idle" ? null : this.#phase.press;
    }

    #later(run: () => void, ms: number): ReturnType<typeof setTimeout> {
        const timer = setTimeout(() => {
            this.#timers.delete(timer);
            run();
        }, ms);
        this.#timers.add(timer);

        return timer;
    }

    /** Swallows the click a pointer makes as it goes up, which comes before the next task. */
    #swallowClick(): void {
        this.#swallow = "until-click";
        this.#later(() => (this.#swallow = "off"), 0);
    }

    /** Called when a pointer goes up, which ends what Escape swallowed. Only a primary one clicks. */
    #endSwallow(event: PointerEvent): void {
        if (event.isPrimary && this.#swallow === "until-up") this.#swallowClick();
    }

    /** The phase if `event` is of its pointer and the tile isn't being put back. */
    #owned(event: PointerEvent): Extract<Phase, { name: "pressed" | "dragging" }> | null {
        const phase = this.#phase;
        if (phase.name === "idle" || phase.name === "returning") return null;

        return event.pointerId === phase.press.pointerId ? phase : null;
    }

    #down(event: PointerEvent): void {
        if (event.isPrimary) this.#swallow = "off";

        const target = event.target as Element;
        const tile = target.closest<HTMLElement>("[data-media-id]");
        if (
            tile === null || event.button !== 0 || !event.isPrimary || this.#options.blocked() ||
            this.#phase.name !== "idle" || target.closest("[data-no-drag]") !== null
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

        this.#phase = { name: "pressed", press };
        this.#last = start;
        if (press.type === "touch") press.hold = this.#later(() => this.#begin(), HOLD_MS);
    }

    #move(event: PointerEvent): void {
        const phase = this.#owned(event);
        if (phase === null) return;

        const point = pointIn(this.#list, event);
        this.#last = point;
        if (phase.name === "pressed") {
            if (!dragged(phase.press.start, point, THRESHOLD)) return;

            // A finger that moves before the hold is over is scrolling.
            if (phase.press.type === "touch") {
                this.#clearPress();

                return;
            }

            this.#begin();
        }

        void this.#follow();
    }

    #begin(): void {
        const phase = this.#phase;
        if (phase.name !== "pressed" || this.#options.blocked()) {
            this.#clearPress();

            return;
        }

        clearTimeout(phase.press.hold);
        this.#phase = { name: "dragging", press: phase.press, order: this.#options.ids() };
        this.#list?.setPointerCapture(phase.press.pointerId);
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
        const phase = this.#owned(event);
        if (phase === null) return;

        if (phase.name === "pressed") {
            this.#clearPress();

            return;
        }

        this.#land();
        // The click that ends the drag lands on the list, where it must not open the tile.
        this.#swallowClick();
        this.#options.onDrop?.(phase.press.id);
    }

    #cancelled(event: PointerEvent): void {
        const phase = this.#owned(event);
        if (phase === null) return;

        // The pointer is gone and makes no click, so nothing is swallowed.
        if (phase.name === "dragging") void this.#putBack();
        else this.#clearPress();
    }

    #key(event: KeyboardEvent): void {
        if (event.key !== "Escape" || this.#phase.name !== "dragging") return;

        event.preventDefault();
        event.stopPropagation();
        // The pointer is usually still down, and its click mustn't open the tile.
        this.#swallow = "until-up";
        void this.#putBack();
    }

    /** Lets go of the tile in the place it is in. */
    #land(): void {
        const id = this.id;

        this.#release();
        this.x = 0;
        this.y = 0;
        this.settling = id;
        this.#later(() => (this.settling = null), SETTLE_MS);
    }

    /** Takes the tile back to where it was before the drag. */
    async #putBack(): Promise<void> {
        const phase = this.#phase;
        if (phase.name !== "dragging") return;

        const returning: Phase = { name: "returning", press: phase.press };
        const id = phase.press.id;
        this.#phase = returning;

        const present = new Set(this.#options.ids());
        if (present.has(id)) {
            this.#options.move(id, phase.order.filter((other) => present.has(other)).indexOf(id));
            await tick();
            if (this.#phase !== returning) return;

            this.#place();
            // The tile has to be drawn where it is before it can slide from there.
            await frame();
            await frame();
        }

        // Not when the list was torn down meanwhile.
        if (this.#phase === returning) this.#land();
    }

    #release(): void {
        const press = this.#press;
        this.#clearPress();
        if (press !== null && this.#list?.hasPointerCapture(press.pointerId)) {
            this.#list.releasePointerCapture(press.pointerId);
        }
    }

    #clearPress(): void {
        clearTimeout(this.#press?.hold);
        this.#phase = idle;
    }
}
