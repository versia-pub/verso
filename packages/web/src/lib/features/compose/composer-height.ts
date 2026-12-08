/**
 * @module The height the editor grows by when the viewer drags the composer's grip, in px
 * beyond its default height, and the device's memory of it.
 */

/** The `localStorage` key of the remembered height. */
export const heightKey = "verso.composer-height";

/** The most it ever grows by, whatever the window. */
export const maxExtra = 1200;

/** The room the dialog and the body's own height keep clear: 2 gaps of 3.5rem and 2 body minimums of 12rem. */
const reservedRem = 31;

/** The most, in whole px, the window of `height` px allows for a root font size of `rem` px. */
export const maxExtraFor = (height: number, rem: number): number =>
    Math.max(0, Math.floor(Math.min(maxExtra, height - reservedRem * rem)));

/** How far an arrow key moves it: 2rem, and 6rem with Shift, at the default font size. */
export const keyStep = 32;
export const keyStepLarge = 96;

/** Rounds `value` into 0 to `max`, and anything that isn't a number to the default. */
export const clampExtra = (value: number, max = maxExtra): number =>
    Number.isFinite(value) ? Math.min(Math.max(Math.round(value), 0), max) : 0;

/** The height a stored string stands for. Anything that isn't a non-negative number is the default. */
export const parseExtra = (raw: string | null): number =>
    raw !== null && /^\d+(\.\d+)?$/.test(raw.trim()) ? clampExtra(Number(raw)) : 0;

/** The height a key sets from `extra` within 0 to `max`, or `undefined` when the key isn't one that resizes. */
export const keyExtra = (
    extra: number,
    key: string,
    shift: boolean,
    max = maxExtra,
): number | undefined => {
    const step = shift ? keyStepLarge : keyStep;

    switch (key) {
        case "ArrowDown":
            return clampExtra(extra + step, max);
        case "ArrowUp":
            return clampExtra(extra - step, max);
        case "Home":
            return 0;
        case "End":
            return max;
        default:
            return undefined;
    }
};

/** The height within 0 to `max` with the pointer at `toY`, for a drag that began at `fromY` with the height `start`. */
export const dragExtra = (start: number, fromY: number, toY: number, max = maxExtra): number =>
    clampExtra(start + toY - fromY, max);

type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;

/** The device's own `localStorage`, which a browser may refuse to hand out. */
const deviceStorage = (): Storage | undefined => {
    try {
        return globalThis.localStorage;
    } catch {
        return undefined;
    }
};

/** The remembered height, or the default when there is none or it can't be read. */
export const readExtra = (storage: Storage | undefined = deviceStorage()): number => {
    try {
        return parseExtra(storage?.getItem(heightKey) ?? null);
    } catch {
        return 0;
    }
};

/** Remembers `extra`, which a refusing storage ignores. The default clears it. */
export const writeExtra = (extra: number, storage: Storage | undefined = deviceStorage()): void => {
    try {
        if (extra > 0) storage?.setItem(heightKey, String(extra));
        else storage?.removeItem(heightKey);
    } catch {
        // A full or blocked storage only costs the memory.
    }
};
