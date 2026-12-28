/**
 * Dragging a bottom sheet, a popover's or a dialog's, down to close it.
 * @module
 */
import type { Attachment } from "svelte/attachments";
import { prefersReducedMotion } from "svelte/motion";
import { dismisses, lockAxis, type Sample, velocityOf } from "./drag.ts";
import { BASE, EASE_OUT } from "./motion.ts";
import { canScroll, scrollersOf } from "./scrollers.ts";

/** The scrim's shade with its sheet dragged `offset` px down: 1 at rest, 0 at the sheet's height. */
export const shadeAt = (offset: number, height: number): number =>
    height <= 0 ? 1 : 1 - Math.min(1, Math.max(0, offset) / height);

/** What `sheetDrag` drags and how it closes it. */
export type SheetDragOptions = {
    /** The element that slides, which is the attached one or inside it. */
    sheet: () => HTMLElement | undefined;
    /** Whether it is a bottom sheet now. */
    isSheet: () => boolean;
    /** Closes the popover or dialog. */
    close: () => void;
    /** Whether a drag past the closing distance puts the sheet back instead. */
    held?: () => boolean;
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

/** Whether `target` is a text field with a selection, which a finger there is moving. */
const isSelecting = (target: Element): boolean =>
    (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) &&
    target === document.activeElement && target.selectionStart !== target.selectionEnd;

/**
 * Lets one finger drag a sheet down to close it. Attach it to the popover or dialog, whose touches
 * outside the sheet are on the scrim. An element with `data-no-sheet-drag` keeps its own.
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
        node.style.removeProperty("--sheet-fade");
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

    // Closed some other way, or about to open. Not every browser sends a dialog `beforetoggle`.
    const onoutsidechange = (): void => {
        if (!closing) reset();
    };

    const slideOut = ({ sheet, offset }: Finger): void => {
        sheet.style.translate = "0 100%";
        // A popover's scrim fades by its own transition. A dialog is the sheet, so its own stays off.
        if (node !== sheet) node.style.removeProperty("transition");
        node.style.removeProperty("--sheet-fade");
        node.style.setProperty("--sheet-shade", "0");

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
        // A popover or dialog inside this one takes its own touches.
        if (target.closest("dialog, [popover]") !== node) return;
        if (target.closest("[data-no-sheet-drag]") !== null) return;

        // A dialog's backdrop is part of it, so its touches are told apart by where they are.
        const onSheet = sheet.contains(target) &&
            touch.clientY >= sheet.getBoundingClientRect().top;

        dragged = sheet;
        finger = {
            x: touch.clientX,
            y: touch.clientY,
            target,
            sheet,
            mode: slide === undefined && onSheet ? "undecided" : "blocked",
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
            const browser = axis === "x" || !event.cancelable || isSelecting(finger.target) ||
                canScroll(scrollersOf(finger.target, finger.sheet), dy);
            finger.mode = browser ? "browser" : "drag";
            if (!browser) {
                finger.sheet.style.transition = "none";
                node.style.transition = "none";
                // The duration of a `::backdrop`'s fade, which inline styles can't reach.
                node.style.setProperty("--sheet-fade", "0s");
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
        const shade = shadeAt(finger.offset, finger.sheet.offsetHeight);
        node.style.setProperty("--sheet-shade", String(shade));
    };

    const ontouchend = (event: TouchEvent): void => {
        const ended = finger;
        finger = undefined;
        if (ended?.mode !== "drag") return;

        // Keeps a short drag from also being a click, unless the sheet never moved.
        if (event.cancelable && ended.offset > 0) event.preventDefault();

        const velocity = velocityOf(ended.samples, event.timeStamp);
        const past = dismisses(ended.offset, velocity, ended.sheet.offsetHeight);
        if (past && !options.held?.()) slideOut(ended);
        else unstyle();
    };

    const listeners = new AbortController();
    const { signal } = listeners;
    node.addEventListener("touchstart", ontouchstart, { passive: true, signal });
    node.addEventListener("touchmove", ontouchmove, { passive: false, signal });
    node.addEventListener("touchend", ontouchend, { signal });
    node.addEventListener("touchcancel", drop, { signal });
    node.addEventListener("beforetoggle", onoutsidechange, { signal });
    node.addEventListener("close", onoutsidechange, { signal });

    return () => {
        listeners.abort();
        reset();
    };
};
