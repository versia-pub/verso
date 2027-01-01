/**
 * Reads and sets where a page is scrolled to, whether the window or its panel scrolls.
 * @module
 */
import type { Page } from "@playwright/test";

type Place = number | "end" | "middle";

/** The box that scrolls a page on a wide screen. */
export const BOX = "main > .page-panel > .panel__scroll";

/** Scrolls what scrolls the page to `to`, if given, and measures it. */
const onScroller = (page: Page, to?: Place): Promise<{ top: number; height: number }> =>
    page.evaluate(({ to, selector }) => {
        const box = document.querySelector(selector);
        const scroller = box !== null && getComputedStyle(box).overflowY === "auto"
            ? box
            : document.scrollingElement;
        if (scroller === null) throw new Error("Nothing scrolls");

        if (to !== undefined) {
            const { scrollHeight, clientHeight } = scroller;
            const top = to === "end"
                ? scrollHeight
                : to === "middle"
                ? (scrollHeight - clientHeight) / 2
                : to;
            scroller.scrollTo({ top, behavior: "instant" });
        }

        return { top: scroller.scrollTop, height: scroller.scrollHeight };
    }, { to, selector: BOX });

export const scrollTop = async (page: Page): Promise<number> => (await onScroller(page)).top;

export const pageHeight = async (page: Page): Promise<number> => (await onScroller(page)).height;

export const scrollPageTo = async (page: Page, to: Place): Promise<void> => {
    await onScroller(page, to);
};

/** Waits until the scroll events of the last scroll have been handled. */
export const nextFrames = (page: Page): Promise<void> =>
    page.evaluate(() =>
        new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )
    );
