/**
 * The number rules of the number stepper: what a typed entry or a step makes of a value.
 * @module
 */

/** The values a number stepper takes: `min` plus whole `step`s, up to `max`. */
export type StepperRange = {
    readonly min: number;
    readonly max: number;
    readonly step: number;
};

const decimals = (n: number): number => String(n).split(".")[1]?.length ?? 0;

/** The value of the range nearest to `n`. */
export const snap = (n: number, { min, max, step }: StepperRange): number => {
    const last = min + Math.floor((max - min) / step) * step;
    const nearest = min + Math.round((n - min) / step) * step;
    const clamped = Math.min(last, Math.max(min, nearest));

    return Number(clamped.toFixed(Math.max(decimals(step), decimals(min))));
};

/** What the text the viewer typed means: `current` if it isn't a number, else the nearest value. */
export const parseEntry = (text: string, range: StepperRange, current: number): number => {
    const trimmed = text.trim();
    const entered = trimmed === "" ? Number.NaN : Number(trimmed);

    return Number.isFinite(entered) ? snap(entered, range) : current;
};

/** `value` moved one step up (`1`) or down (`-1`), kept within the range. */
export const stepBy = (value: number, direction: 1 | -1, range: StepperRange): number =>
    snap(value + direction * range.step, range);
