/**
 * Pulling a page down from its top to refresh it.
 * @module
 */
import { lockAxis, SLOP } from "./drag.ts";
import { canScroll, scrollersOf } from "./scrollers.ts";

/** Where the page rests while it refreshes, and how far down it must be pulled for that. */
export const HOLD = 56;
/** What the offset never passes. */
const LIMIT = 140;
/** How much of the finger's first travel the page follows. */
const FOLLOW = 0.6;

/** How far down the page sits with the finger `dy` px below where it landed. */
export const pullOffset = (dy: number): number =>
    LIMIT * (1 - Math.exp(-FOLLOW * Math.max(0, dy - SLOP) / LIMIT));

/** What `listenForPull` asks and tells. */
export type PullOptions = {
    /** Whether a pull may start now. */
    ready: () => boolean;
    /** Puts the page `offset` px down, under the finger. */
    move: (offset: number) => void;
    /** The pull has ended, and `refresh` says whether it was far enough. */
    release: (refresh: boolean) => void;
};

type Finger = {
    x: number;
    y: number;
    target: Element;
    /** The page or the top bar, whichever the touch began in. */
    area: Element;
    pulling: boolean;
    offset: number;
};

/** Follows one finger pulling the page down, until the returned function is called. */
export const listenForPull = ({ ready, move, release }: PullOptions): () => void => {
    let finger: Finger | undefined;

    /** Lets go without refreshing. */
    const drop = (): void => {
        const pulling = finger?.pulling;
        finger = undefined;
        if (pulling) release(false);
    };

    // A removed element's touch events no longer reach the document.
    const onstray = ({ target }: Event): void => {
        if (target instanceof Node && !target.isConnected) drop();
    };

    const ontouchstart = (event: TouchEvent): void => {
        // A second finger ends the pull.
        drop();

        const { target } = event;
        const touch = event.touches[0];
        if (event.touches.length > 1 || touch === undefined) return;
        if (
            !(target instanceof Element) ||
            target.closest("dialog, [popover], [data-no-pull]") !== null
        ) return;
        const area = target.closest("main, header.top-bar");
        const zoomed = (globalThis.visualViewport?.scale ?? 1) > 1;
        if (area === null || globalThis.scrollY > 0 || zoomed || !ready()) return;

        const { clientX: x, clientY: y } = touch;
        finger = { x, y, target, area, pulling: false, offset: 0 };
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
        if (!finger.pulling) {
            const axis = lockAxis(touch.clientX - finger.x, dy);
            if (axis === undefined) return;

            // An event that can't be cancelled means the browser is already scrolling.
            const browser = axis === "x" || dy < 0 || !event.cancelable ||
                canScroll(scrollersOf(finger.target, finger.area), dy);
            if (browser) {
                finger = undefined;

                return;
            }
            finger.pulling = true;
        }

        if (event.cancelable) event.preventDefault();
        finger.offset = pullOffset(dy);
        move(finger.offset);
    };

    const ontouchend = (event: TouchEvent): void => {
        const ended = finger;
        finger = undefined;
        if (!ended?.pulling) return;

        // Keeps a pull from also being a tap on a post.
        if (event.cancelable) event.preventDefault();
        release(ended.offset >= HOLD);
    };

    // Only at the top, so that scrolling further down never waits for script.
    const onscroll = (): void => {
        if (globalThis.scrollY <= 0) {
            document.addEventListener("touchmove", ontouchmove, { passive: false });
        } else {
            document.removeEventListener("touchmove", ontouchmove);
        }
    };

    document.addEventListener("touchstart", ontouchstart, { passive: true });
    document.addEventListener("touchend", ontouchend);
    document.addEventListener("touchcancel", drop);
    globalThis.addEventListener("scroll", onscroll, { passive: true });
    onscroll();

    return () => {
        document.removeEventListener("touchstart", ontouchstart);
        document.removeEventListener("touchmove", ontouchmove);
        document.removeEventListener("touchend", ontouchend);
        document.removeEventListener("touchcancel", drop);
        globalThis.removeEventListener("scroll", onscroll);
    };
};
