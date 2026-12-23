/**
 * The phone top bar a page asks for: a title and a way back, or the timeline switcher.
 * @module
 */
import { type PageTopBarContent, useApp } from "../ui/app-context.ts";

/** What the page below the layout set for the phone top bar. */
export class PageTopBar {
    /** Raw, so a page's cleanup can tell by identity whether it is still the page's own. */
    current = $state.raw<PageTopBarContent>();
}

/**
 * Shows `get()` in the phone top bar while the calling page is mounted. `back` defaults to "/", and
 * `null` shows the menu button instead. Visitors have no menu, so theirs goes back to "/".
 */
export const usePageTopBar = (
    get: () =>
        | { title: string; back?: string | null; timeline?: never }
        | { timeline: string; title?: never; back?: never },
): void => {
    const bar = useApp().topBar;

    $effect(() => {
        const asked = get();
        const mine: PageTopBarContent = asked.timeline === undefined
            ? { title: asked.title, back: asked.back === null ? undefined : asked.back ?? "/" }
            : { timeline: asked.timeline };
        bar.current = mine;

        return () => {
            if (bar.current === mine) bar.current = undefined;
        };
    });
};
