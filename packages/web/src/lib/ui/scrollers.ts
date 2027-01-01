/**
 * What scrolls up and down under a finger, and whether it still can.
 * @module
 */

/** How near the top of the page counts as at the top, in pixels. */
export const TOP = 8;

/** The scroll metrics of an element that scrolls up and down. */
export type Scroller = { scrollTop: number; scrollHeight: number; clientHeight: number };

/** Whether any of `scrollers` can still scroll the way a finger moving `dy` px pushes it. */
export const canScroll = (scrollers: readonly Scroller[], dy: number): boolean =>
    scrollers.some(({ scrollTop, scrollHeight, clientHeight }) =>
        // A fractional `scrollTop` ends just short of the bottom, as the heights are whole.
        dy > 0 ? scrollTop > 0 : scrollHeight - clientHeight - scrollTop >= 1
    );

/** The elements from `target` up to `end`, or the root, that scroll up and down. */
export const scrollersOf = (target: Element, end?: Element): Element[] => {
    const found: Element[] = [];
    for (let element: Element | null = target; element !== null; element = element.parentElement) {
        if (/auto|scroll/.test(getComputedStyle(element).overflowY)) found.push(element);
        if (element === end) break;
    }

    return found;
};
