/**
 * What a drag is judged by: the axis it takes, its speed and whether it dismisses what it drags.
 * @module
 */

/** Movement under this is still a tap, and over it picks the axis of a drag. */
export const SLOP = 8;
const VELOCITY_MS = 100;
const FLICK_SPEED = 0.5;
const FLICK_MIN_OFFSET = 24;

/** A pointer position at a time, along one axis. */
export type Sample = { time: number; offset: number };

/** The speed in px/ms over the samples of the last 100 ms before `now`, or 0 with under two. */
export const velocityOf = (samples: Sample[], now: number): number => {
    const recent = samples.filter(({ time }) => now - time <= VELOCITY_MS);
    const first = recent[0];
    const last = recent[recent.length - 1];

    if (first === undefined || last === undefined || last.time <= first.time) return 0;

    return (last.offset - first.offset) / (last.time - first.time);
};

/** The axis a drag of `dx` and `dy` px has taken, or `undefined` while it is too short to tell. */
export const lockAxis = (dx: number, dy: number): "x" | "y" | undefined => {
    if (Math.hypot(dx, dy) < SLOP) return undefined;

    return Math.abs(dy) > Math.abs(dx) ? "y" : "x";
};

/**
 * Whether a vertical drag of `offset` px released at `velocity` px/ms dismisses what it drags,
 * which is `height` px tall.
 */
export const dismisses = (offset: number, velocity: number, height: number): boolean => {
    if (Math.abs(offset) > height / 4) return true;

    const sameWay = Math.sign(velocity) === Math.sign(offset);

    return Math.abs(velocity) > FLICK_SPEED && sameWay && Math.abs(offset) > FLICK_MIN_OFFSET;
};
