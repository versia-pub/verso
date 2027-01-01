/**
 * Keeping a control under the pointer while a change to the page reflows what is above it.
 * @module
 */
import { tick } from "svelte";
import { pageScroll } from "../../ui/page-scroll.svelte.ts";

/**
 * Runs `change` and scrolls so `element` stays where it was in the viewport. The page's own
 * updates are awaited first, so a change that is applied by an effect has been laid out before
 * the element is measured again.
 */
export const keepInView = async (element: Element, change: () => void): Promise<void> => {
    const before = element.getBoundingClientRect().top;

    change();
    await tick();

    const shift = element.getBoundingClientRect().top - before;
    if (shift !== 0) pageScroll.scrollBy(shift);
};
