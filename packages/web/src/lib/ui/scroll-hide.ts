/**
 * Whether a floating button steps aside for a page being read, from scroll positions alone.
 * @module
 */
import { TOP } from "./scrollers.ts";

/** How far the page scrolls one way before the button hides or comes back, in pixels. */
export const TURN = 16;

/** Whether the button is hidden, and the scrolling that decides it. */
export type ScrollHide = {
    readonly hidden: boolean;
    readonly position: number;
    /** As far as the page scrolled at the time. */
    readonly furthest: number;
    /** How far the page has scrolled since it last turned, negative upwards. */
    readonly travel: number;
};

// A rubber band goes past either end of the page, and its bounce back isn't scrolling.
const clamp = (position: number, furthest: number): number =>
    Math.max(0, Math.min(position, furthest));

/** The state on arriving at a page, which shows the button wherever the page is scrolled to. */
export const shownAt = (position: number, furthest: number): ScrollHide => ({
    hidden: false,
    position: clamp(position, furthest),
    furthest,
    travel: 0,
});

/** The state after the page scrolls to `position`, where `furthest` is as far as it scrolls. */
export const scrolledTo = (state: ScrollHide, position: number, furthest: number): ScrollHide => {
    const at = clamp(position, furthest);
    // A page that got shorter takes the last position with it, which isn't scrolling up.
    const moved = at - clamp(state.position, furthest);
    // The browser moves a page by as much as it grew or shrank above what is on screen.
    const grown = furthest - state.furthest;
    const anchored = grown !== 0 && Math.abs(moved - grown) <= 1;
    const step = anchored ? 0 : moved;
    const travel = step * state.travel < 0 ? step : state.travel + step;
    const hidden = at > TOP && travel > -TURN && (state.hidden || travel >= TURN);

    return { hidden, position: at, furthest, travel };
};
