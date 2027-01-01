import type { Attachment } from "svelte/attachments";
import { pageScroll } from "./page-scroll.svelte.ts";
import { scrollersOf } from "./scrollers.ts";

/** How far off screen something starts to load, in pixels. */
const PRELOAD = 600;

const watch = (element: Element, rootMargin: string, near: () => void): () => void => {
    // Read so that it watches again for another scroller, as a box that stops scrolling would
    // have all it holds count as near.
    void pageScroll.element;
    const parent = element.parentElement;
    // A margin around the window is cut off by a box that scrolls, so that box is the root.
    const root = parent === null ? null : scrollersOf(parent)[0] ?? null;
    const observer = new IntersectionObserver((entries) => {
        if (entries.some(({ isIntersecting }) => isIntersecting)) near();
    }, { root, rootMargin });
    observer.observe(element);

    return () => observer.disconnect();
};

/**
 * Calls `load` while the element, which sits at the end of a list, is near the screen. Attach it
 * only while there is a page to ask for: each attach reports again, so a short page asks again.
 */
export const nearEnd = (load: () => void): Attachment => (element) =>
    watch(element, `0px 0px ${PRELOAD}px 0px`, load);

/** Calls `load` once, when the element first comes near the screen from either side. */
export const onceNear = (load: () => void): Attachment => {
    let called = false;

    return (element) => {
        if (called) return;

        const stop = watch(element, `${PRELOAD}px 0px`, () => {
            if (called) return;

            called = true;
            stop();
            load();
        });

        return stop;
    };
};
