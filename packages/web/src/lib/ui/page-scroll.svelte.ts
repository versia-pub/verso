/**
 * What scrolls the open page: the box in its panel from 700px wide, and else the window.
 * @module
 */
import type { Attachment } from "svelte/attachments";
import { MediaQuery } from "svelte/reactivity";
import { PHONE } from "./phone.ts";

let box = $state.raw<HTMLElement>();

// Listens from the start, before `phone` does on its first read, so that the new scroller has its
// place before anything reads it.
const query = matchMedia(PHONE);
let wasPhone = query.matches;
// Where the page was last scrolled to. The old scroller is clamped by the time of a change.
let last = 0;

query.addEventListener("change", () => {
    wasPhone = query.matches;
    if (box === undefined) return;

    (wasPhone ? globalThis : box).scrollTo({ top: last, behavior: "instant" });
});

const phone = new MediaQuery(PHONE);

const attach: Attachment<HTMLElement> = (element) => {
    box = element;
    const keep = (): void => {
        // Between the breakpoint and its change event, the scrollers are already clamped.
        if (query.matches !== wasPhone) return;

        last = wasPhone ? globalThis.scrollY : element.scrollTop;
    };
    keep();
    element.addEventListener("scroll", keep, { passive: true });
    globalThis.addEventListener("scroll", keep, { passive: true });

    return () => {
        element.removeEventListener("scroll", keep);
        globalThis.removeEventListener("scroll", keep);
        if (box === element) box = undefined;
    };
};

/** The scroll of the open page. */
export const pageScroll = {
    /** The box that scrolls the page, or `undefined` when the window does. */
    get element(): HTMLElement | undefined {
        return phone.current ? undefined : box;
    },
    /** Where the page is scrolled to. */
    get top(): number {
        return this.element?.scrollTop ?? globalThis.scrollY;
    },
    scrollTo(top: number, behavior: ScrollBehavior): void {
        (this.element ?? globalThis).scrollTo({ top, behavior });
    },
    /** Scrolls by `top` at once. */
    scrollBy(top: number): void {
        (this.element ?? globalThis).scrollBy({ top, behavior: "instant" });
    },
    /** Goes on the box of the page's panel. */
    attach,
};
