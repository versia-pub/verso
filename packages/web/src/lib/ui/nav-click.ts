/**
 * Clicks on the app's nav links, which act on the page they are already on.
 * @module
 */
import { prefersReducedMotion } from "svelte/motion";
import { staysOnPage } from "../app/tab-scroll.ts";
import type { NavPlace } from "../routes/nav.ts";
import { pageScroll } from "./page-scroll.svelte.ts";
import { TOP } from "./scrollers.ts";

/**
 * Scrolls the page at `pathname` to the top, or refreshes it when it is there, if `entry` is its
 * link. Other clicks navigate.
 */
export const onNavClick = (
    event: MouseEvent,
    entry: NavPlace,
    pathname: string,
    refresh: (() => void) | undefined,
): void => {
    if (!staysOnPage(event, entry, pathname, refresh !== undefined)) return;

    event.preventDefault();
    if (refresh !== undefined && pageScroll.top <= TOP) {
        refresh();
    } else {
        const behavior = prefersReducedMotion.current ? "auto" : "smooth";
        pageScroll.scrollTo(0, behavior);
    }
};
