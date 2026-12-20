/**
 * Keeps the rows of a feed that are far off screen as empty boxes, so a long feed stays cheap.
 * @module
 */
import { getContext, setContext } from "svelte";
import { coalesced, heightsOf, overlaps, reach } from "./feed-window.ts";

/** A row of a windowed feed. */
export class WindowedRow {
    /** Whether the row has its content, or only an empty box of its last height. */
    shown: boolean = $state(true);
    readonly id: string;
    readonly #heights: () => ReadonlyMap<string, number>;

    constructor(id: string, heights: () => ReadonlyMap<string, number>) {
        this.id = id;
        this.#heights = heights;
        // A row with no known height has to show, to be measured.
        this.shown = !heights().has(id);
    }

    /** The height the row had when it was last shown, in pixels. */
    get height(): number | undefined {
        return this.#heights().get(this.id);
    }
}

/** Whether the shown row `element` has to stay as it is, whatever its place: it holds focus, plays media, is leaving or has content marked to keep. */
const keeps = (element: HTMLElement): boolean =>
    element.contains(document.activeElement) ||
    element.querySelector("[data-feed-keep]") !== null ||
    element.closest("[inert]") !== null ||
    [...element.querySelectorAll<HTMLMediaElement>("video, audio")].some((media) => !media.paused);

/** Decides which rows of one feed show their content, from where they are on screen. */
export class FeedWindow {
    readonly #feed: () => object;
    readonly #scroller: () => HTMLElement | undefined;
    readonly #rows = new Map<HTMLElement, WindowedRow>();
    readonly #frame = coalesced(() => this.update(), requestAnimationFrame);
    readonly #soon = coalesced(() => this.update(), queueMicrotask);
    // A row that grows or shrinks moves the others into or out of reach without a scroll. Updating
    // in the next frame keeps changes from resizing what the observer watches in the same frame.
    readonly #sizes = new ResizeObserver(() => this.#frame());

    /** `feed` is the feed the rows are of, and `scroller` the element that scrolls it, if not the page. */
    constructor(feed: () => object, scroller: () => HTMLElement | undefined) {
        this.#feed = feed;
        this.#scroller = scroller;
    }

    #heights = (): Map<string, number> => heightsOf(this.#feed());

    /** The row for `id`, to be shown or not before it has an element. */
    row(id: string): WindowedRow {
        return new WindowedRow(id, this.#heights);
    }

    /** Watches `element`, which holds `row`, until the returned function is called. */
    attach(row: WindowedRow, element: HTMLElement): () => void {
        this.#rows.set(element, row);
        this.#sizes.observe(element);
        this.#soon();

        return () => {
            this.#rows.delete(element);
            this.#sizes.unobserve(element);
        };
    }

    /** Shows the rows near the view, and the ones that have to stay, and empties the others. */
    update(): void {
        const scroller = this.#scroller();
        const heights = this.#heights();
        const range = reach(scroller?.getBoundingClientRect() ?? { top: 0, bottom: innerHeight });

        // All reads come before the writes, which would move what the reads measure.
        const changing = [...this.#rows].filter(([element, row]) => {
            const rect = element.getBoundingClientRect();
            if (row.shown && rect.height > 0) heights.set(row.id, rect.height);

            const wanted = !heights.has(row.id) ||
                overlaps(rect, range) ||
                // Set by a list whose code looks for other rows' content, like the next open request.
                element.closest("[data-feed-keep]") !== null ||
                (row.shown && keeps(element));

            return wanted !== row.shown;
        });

        for (const [, row] of changing) row.shown = !row.shown;
    }

    /** Updates while the feed scrolls and the window resizes, until the returned function is called. */
    listen(): () => void {
        const target = this.#scroller() ?? window;
        const update = this.#frame;
        target.addEventListener("scroll", update, { passive: true });
        addEventListener("resize", update);

        return () => {
            target.removeEventListener("scroll", update);
            removeEventListener("resize", update);
        };
    }
}

const key = Symbol("feed-window");

/** Makes `feedWindow` available to the rows below the caller. */
export const provideFeedWindow = (feedWindow: FeedWindow): void => {
    setContext(key, feedWindow);
};

/** The window of the feed list the caller is in. */
export const useFeedWindow = (): FeedWindow => {
    const feedWindow = getContext<FeedWindow | undefined>(key);
    if (feedWindow === undefined) throw new Error("a feed row needs a feed list around it");

    return feedWindow;
};
