/**
 * Scrolls the page's panel for the wheel and keys that the browser would give the window.
 * @module
 */
import { prefersReducedMotion } from "svelte/motion";
import { pageScroll } from "./page-scroll.svelte.ts";
import { scrollersOf } from "./scrollers.ts";

/** How far a wheel that counts in lines moves for one, in pixels. */
const LINE = 16;
/** How far an arrow key moves, in pixels. */
const ARROW = 40;

/** A wheel's `deltaY` in pixels, in a box `height` px tall. */
export const wheelDistance = (
    { deltaY, deltaMode }: Pick<WheelEvent, "deltaY" | "deltaMode">,
    height: number,
): number => deltaY * (deltaMode === 1 ? LINE : deltaMode === 2 ? height : 1);

/** Where `key` takes a box scrolled as `box` is, or `undefined` if it doesn't scroll one. */
export const keyTop = (
    key: string,
    shift: boolean,
    { scrollTop, clientHeight, scrollHeight }: Pick<
        Element,
        "scrollTop" | "clientHeight" | "scrollHeight"
    >,
): number | undefined => {
    // As browsers page, keeping some of what was in view.
    const page = Math.max(clientHeight * 0.875, clientHeight - ARROW);
    if (key === " ") return scrollTop + (shift ? -page : page);
    // Shift with the others selects text.
    if (shift) return undefined;

    const tops: Partial<Record<string, number>> = {
        ArrowUp: scrollTop - ARROW,
        ArrowDown: scrollTop + ARROW,
        PageUp: scrollTop - page,
        PageDown: scrollTop + page,
        Home: 0,
        End: scrollHeight,
    };

    return tops[key];
};

/** Whether the wheel and keys at `target` are for something over the page. */
const isOverlaid = (target: Element): boolean =>
    target.closest("dialog, [popover]") !== null ||
    document.querySelector("dialog:modal") !== null;

/** Whether `target` is in something that overflows and scrolls by itself. */
const scrollsItself = (target: Element): boolean =>
    scrollersOf(target, document.body).some(
        ({ scrollHeight, clientHeight }) => scrollHeight > clientHeight,
    );

const onwheel = (event: WheelEvent): void => {
    const box = pageScroll.element;
    const { target } = event;
    if (box === undefined || !(target instanceof Element) || box.contains(target)) return;
    // With Ctrl the wheel zooms, and with Shift it goes sideways.
    if (event.ctrlKey || event.shiftKey || event.defaultPrevented) return;
    if (isOverlaid(target) || scrollsItself(target)) return;

    pageScroll.scrollBy(wheelDistance(event, box.clientHeight));
};

const onkeydown = (event: KeyboardEvent): void => {
    const box = pageScroll.element;
    const { target, key } = event;
    if (box === undefined || !(target instanceof HTMLElement)) return;
    if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;

    // These take the keys for themselves.
    if (target.isContentEditable || target.closest("input, textarea, select, video, audio")) {
        return;
    }
    if (key === " " && target.closest("button, summary")) return;

    const top = keyTop(key, event.shiftKey, box);
    if (top === undefined || isOverlaid(target) || scrollsItself(target)) return;

    // Or the browser may scroll a second time.
    event.preventDefault();
    const instant = event.repeat || prefersReducedMotion.current;
    pageScroll.scrollTo(top, instant ? "instant" : "smooth");
};

/** Listens for the wheel and keys, until the returned function is called. */
export const listenForPageScroll = (): () => void => {
    const listeners = new AbortController();
    const { signal } = listeners;
    globalThis.addEventListener("wheel", onwheel, { passive: true, signal });
    globalThis.addEventListener("keydown", onkeydown, { signal });

    return () => listeners.abort();
};
