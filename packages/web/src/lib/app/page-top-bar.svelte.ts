/**
 * The phone top bar a page asks for: a title and a way back, the timeline switcher or the search.
 * @module
 */
import { type PageTopBarContent, type TopBarAction, useApp } from "../ui/app-context.ts";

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
        | {
            title: string;
            back?: string | null;
            action?: TopBarAction;
            timeline?: never;
            results?: never;
        }
        | Exclude<PageTopBarContent, { readonly title: string }>,
): void => {
    const bar = useApp().topBar;

    $effect(() => {
        const asked = get();
        const mine: PageTopBarContent = asked.title === undefined ? asked : {
            title: asked.title,
            back: asked.back === null ? undefined : asked.back ?? "/",
            action: asked.action,
        };
        bar.current = mine;

        return () => {
            if (bar.current === mine) bar.current = undefined;
        };
    });
};
