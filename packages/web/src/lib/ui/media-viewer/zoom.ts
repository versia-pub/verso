/**
 * Moves the media viewer in or out with a view transition: the picture travels between its tile
 * and its slide while the page fades.
 * @module
 */
import { prefersReducedMotion } from "svelte/motion";
import { browserRanTransition } from "../../app/view-transition-dom.ts";

const NAME = "media-viewer";

// The newest transition clears the names, since it also ends one it cuts short.
const named = new Set<HTMLElement>();
let latest: ViewTransition | undefined;

// Skipped transitions reject with these. Anything else is a real error.
const skipped = (error: unknown): void => {
    const expected = error instanceof DOMException &&
        (error.name === "AbortError" || error.name === "InvalidStateError");
    if (!expected) reportError(error);
};

/**
 * Runs `update`, which opens or closes the viewer. The picture `from` travels to the one `to`
 * finds once `update` is done, or the page only fades when there is no `from`. Without view
 * transitions, or when motion isn't welcome, `update` runs alone and the viewer's own styles fade.
 */
export const zoom = async (
    kind: "opening" | "closing",
    from: HTMLElement | undefined,
    to: () => HTMLElement | undefined,
    update: () => Promise<void>,
): Promise<void> => {
    // A swipe back has already animated the close.
    const browserRan = kind === "closing" && browserRanTransition();
    if (
        !("startViewTransition" in document) || document.hidden || prefersReducedMotion.current ||
        browserRan
    ) {
        await update();

        return;
    }

    const root = document.documentElement;
    const name = (element: HTMLElement): void => {
        element.style.viewTransitionName = NAME;
        named.add(element);
    };
    const clear = (): void => {
        for (const element of named) element.style.removeProperty("view-transition-name");
        named.clear();
    };

    // A transition still running keeps its names until it ends, and this one cuts it short.
    clear();
    root.classList.remove("media-opening", "media-closing");
    root.classList.add(`media-${kind}`);
    if (from !== undefined) name(from);

    const transition = document.startViewTransition(async () => {
        // Two elements with one name would end the transition.
        clear();

        await update();

        const target = from === undefined ? undefined : to();
        if (target !== undefined) name(target);
    });
    latest = transition;
    transition.ready.catch(skipped);
    transition.finished.catch(skipped).finally(() => {
        if (latest !== transition) return;

        clear();
        root.classList.remove("media-opening", "media-closing");
    });

    await transition.updateCallbackDone;
};
