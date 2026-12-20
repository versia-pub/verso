/**
 * The phone top bar a page asks for: a title and a way back.
 * @module
 */
import { useApp } from "../ui/app-context.ts";

/** What the page below the layout set for the phone top bar. */
export class PageTopBar {
    /**
     * The title and the href to go to when there is no history to go back in. Raw, so a page's
     * cleanup can tell by identity whether it is still the page's own.
     */
    current = $state.raw<{ readonly title: string; readonly back: string }>();
}

/** Shows `get()` in the phone top bar while the calling page is mounted. `back` defaults to "/". */
export const usePageTopBar = (get: () => { title: string; back?: string }): void => {
    const bar = useApp().topBar;

    $effect(() => {
        const { title, back = "/" } = get();
        const mine = { title, back };
        bar.current = mine;

        return () => {
            if (bar.current === mine) bar.current = undefined;
        };
    });
};
