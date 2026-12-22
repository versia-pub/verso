/**
 * Dragging a bottom sheet down to close it.
 * @module
 */
import type { Attachment } from "svelte/attachments";
import { prefersReducedMotion } from "svelte/motion";
import { dismisses, lockAxis, type Sample, velocityOf } from "./drag.ts";
import { BASE, EASE_OUT } from "./motion.ts";

/** The media query under which menus and the emoji picker are bottom sheets. */
export const PHONE = "(width < 43.75em)";

/** The scroll metrics of an element that scrolls up and down. */
export type Scroller = { scrollTop: number; scrollHeight: number; clientHeight: number };

/** Whether any of `scrollers` can still scroll the way a finger moving `dy` px pushes it. */
export const canScroll = (scrollers: readonly Scroller[], dy: number): boolean =>
    scrollers.some(({ scrollTop, scrollHeight, clientHeight }) =>
        // A fractional `scrollTop` ends just short of the bottom, as the heights are whole.
        dy > 0 ? scrollTop > 0 : scrollHeight - clientHeight - scrollTop >= 1
    );

/** The scrim's shade with its sheet dragged `offset` px down: 1 at rest, 0 at the sheet's height. */
export const shadeAt = (offset: number, height: number): number =>
    height <= 0 ? 1 : 1 - Math.min(1, Math.max(0, offset) / height);

/** What `sheetDrag` drags and how it closes it. */
export type SheetDragOptions = {
    /** The element that slides, which is the popover itself or inside it. */
    sheet: () => HTMLElement | undefined;
    /** Whether it is a bottom sheet now. */
    isSheet: () => boolean;
    /** Hides the popover. */
    close: () => void;
};

type Finger = {
    x: number;
    y: number;
    target: Element;
    sheet: HTMLElement;
    /** `browser` leaves the touch to scroll or tap, and `blocked` must not scroll the page. */
    mode: "undecided" | "drag" | "browser" | "blocked";
    offset: number;
    samples: Sample[];
};

/** The elements from `target` up to `sheet` that scroll up and down. */
const scrollersOf = (target: Element, sheet: Element): Element[] => {
    const found: Element[] = [];
    for (let element: Element | null = target; element !== null; element = element.parentElement) {
        if (/auto|scroll/.test(getComputedStyle(element).overflowY)) found.push(element);
        if (element === sheet) break;
    }

    return found;
};

/**
 * Lets one finger drag a popover's sheet down to close it. Attach it to the popover, whose touches
 * outside the sheet are on the scrim.
 */
export const sheetDrag = (options: SheetDragOptions): Attachment<HTMLElement> => (node) => {
    let finger: Finger | undefined;
    let dragged: HTMLElement | undefined;
    let slide: Animation | undefined;
    let closing = false;

    /** Takes the drag's inline styles off, so the stylesheet places the sheet. */
    const unstyle = (): void => {
        dragged?.style.removeProperty("translate");
        dragged?.style.removeProperty("transition");
        node.style.removeProperty("transition");
        node.style.removeProperty("--sheet-shade");
    };

    /** Lets go of the finger, and the sheet eases back unless it is on its way out. */
    const drop = (): void => {
        finger = undefined;
        if (slide === undefined) unstyle();
    };

    const endSlide = (): void => {
        if (slide === undefined) return;
        slide.cancel();
        slide = undefined;
        // Hidden before its style is computed again, the sheet would skip its next `@starting-style`.
        void dragged?.offsetHeight;
    };

    const reset = (): void => {
        endSlide();
        drop();
    };

    const close = (): void => {
        // Hides it while transitions are off, and computes that, so taking the styles off moves nothing.
        node.style.transition = "none";
        endSlide();
        closing = true;
        options.close();
        closing = false;
        void node.offsetHeight;
        reset();
    };

    // Closed some other way, or about to open.
    const onbeforetoggle = (): void => {
        if (!closing) reset();
    };

    const slideOut = ({ sheet, offset }: Finger): void => {
        sheet.style.translate = "0 100%";
        // A scrim fades with it, by its own transition.
        if (node !== sheet) {
            node.style.removeProperty("transition");
            node.style.setProperty("--sheet-shade", "0");
        }

        if (prefersReducedMotion.current) {
            close();

            return;
        }

        const animation = sheet.animate(
            [{ translate: `0 ${offset}px` }, { translate: "0 100%" }],
            { duration: BASE, easing: EASE_OUT },
        );
        animation.onfinish = () => {
            if (slide === animation) close();
        };
        slide = animation;
    };

    // A touch ends on the element it began on, whose events no longer reach the popover once it is gone.
    const onstray = ({ target }: Event): void => {
        if (target instanceof Node && !node.contains(target)) drop();
    };

    const ontouchstart = (event: TouchEvent): void => {
        // A second finger ends the drag, and a first one finds any leftover of an unfinished one.
        drop();

        const { target } = event;
        const sheet = options.sheet();
        const touch = event.touches[0];
        if (event.touches.length > 1 || !options.isSheet()) return;
        if (sheet === undefined || touch === undefined || !(target instanceof Element)) return;
        // A popover inside this one takes its own touches.
        if (target.closest("[popover]") !== node) return;

        dragged = sheet;
        finger = {
            x: touch.clientX,
            y: touch.clientY,
            target,
            sheet,
            mode: slide === undefined && sheet.contains(target) ? "undecided" : "blocked",
            offset: 0,
            samples: [],
        };
        target.addEventListener("touchend", onstray, { once: true });
        target.addEventListener("touchcancel", onstray, { once: true });
    };

    const ontouchmove = (event: TouchEvent): void => {
        const touch = event.touches[0];
        if (finger === undefined || touch === undefined) return;
        if (event.touches.length > 1) {
            drop();

            return;
        }

        const dy = touch.clientY - finger.y;
        if (finger.mode === "undecided") {
            const axis = lockAxis(touch.clientX - finger.x, dy);
            if (axis === undefined) return;

            // An event that can't be cancelled means the browser is already scrolling.
            const browser = axis === "x" || !event.cancelable ||
                canScroll(scrollersOf(finger.target, finger.sheet), dy);
            finger.mode = browser ? "browser" : "drag";
            if (!browser) {
                finger.sheet.style.transition = "none";
                node.style.transition = "none";
            }
        }
        if (finger.mode === "browser") return;

        if (event.cancelable) event.preventDefault();
        if (finger.mode === "blocked") return;

        finger.offset = Math.max(0, dy);
        finger.samples = [
            ...finger.samples.slice(-9),
            { time: event.timeStamp, offset: finger.offset },
        ];
        finger.sheet.style.translate = `0 ${finger.offset}px`;
        if (node !== finger.sheet) {
            const shade = shadeAt(finger.offset, finger.sheet.offsetHeight);
            node.style.setProperty("--sheet-shade", String(shade));
        }
    };

    const ontouchend = (event: TouchEvent): void => {
        const ended = finger;
        finger = undefined;
        if (ended?.mode !== "drag") return;

        // Keeps a short drag from also being a click.
        if (event.cancelable) event.preventDefault();

        const velocity = velocityOf(ended.samples, event.timeStamp);
        if (dismisses(ended.offset, velocity, ended.sheet.offsetHeight)) slideOut(ended);
        else unstyle();
    };

    node.addEventListener("touchstart", ontouchstart, { passive: true });
    node.addEventListener("touchmove", ontouchmove, { passive: false });
    node.addEventListener("touchend", ontouchend);
    node.addEventListener("touchcancel", drop);
    node.addEventListener("beforetoggle", onbeforetoggle);

    return () => {
        node.removeEventListener("touchstart", ontouchstart);
        node.removeEventListener("touchmove", ontouchmove);
        node.removeEventListener("touchend", ontouchend);
        node.removeEventListener("touchcancel", drop);
        node.removeEventListener("beforetoggle", onbeforetoggle);
        reset();
    };
};
