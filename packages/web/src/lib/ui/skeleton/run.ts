/**
 * How long skeletons have been on screen, shared so that a page passing through several loading
 * stages, each with its own skeleton, doesn't blink between them.
 * @module
 */

/** How old a run is before its skeletons show, in ms, so that a faster load shows none. */
export const SKELETON_DELAY = 150;

/** The longest time with no skeleton mounted that doesn't end a run, in ms. */
const GAP = 100;

/** A run of skeletons, which lasts while any is mounted and across a short gap. */
export class SkeletonRun {
    readonly #now: () => number;
    #mounted = 0;
    #began = 0;
    #left = -Infinity;

    constructor(now: () => number = () => performance.now()) {
        this.#now = now;
    }

    /** Adds a skeleton and returns how long ago the run began, in ms. */
    enter(): number {
        const now = this.#now();
        if (this.#mounted === 0 && now - this.#left > GAP) this.#began = now;
        this.#mounted++;

        return now - this.#began;
    }

    /** Removes a skeleton. */
    leave(): void {
        this.#mounted--;
        this.#left = this.#now();
    }
}

/** The run that every skeleton on the page is part of. */
export const skeletonRun = new SkeletonRun();
