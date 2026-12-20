/**
 * The decisions behind a windowed feed: what is near enough to show, and how often to ask.
 * @module
 */

/** A vertical extent, in pixels from the top of the page. */
export type Span = {
    readonly top: number;
    readonly bottom: number;
};

/** `view`, and as much again above and below it. */
export const reach = (view: Span): Span => {
    const height = view.bottom - view.top;

    return { top: view.top - height, bottom: view.bottom + height };
};

/** Whether `row` shares any height with `range`. A row that only touches it doesn't. */
export const overlaps = (row: Span, range: Span): boolean =>
    row.bottom > range.top && row.top < range.bottom;

const heights = new WeakMap<object, Map<string, number>>();

/** The last measured heights of the rows of `feed`, by row id, which outlive the page that showed it. */
export const heightsOf = (feed: object): Map<string, number> => {
    let map = heights.get(feed);
    if (map === undefined) heights.set(feed, map = new Map());

    return map;
};

/** Runs `run` once per `schedule`, however often the result is called before it does. */
export const coalesced = (
    run: () => void,
    schedule: (callback: () => void) => void,
): () => void => {
    let pending = false;

    return () => {
        if (pending) return;

        pending = true;
        schedule(() => {
            pending = false;
            run();
        });
    };
};
