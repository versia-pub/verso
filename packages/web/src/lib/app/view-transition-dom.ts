/**
 * Moves a post, or an account's avatar, from its row to its place on the page it opens, or back,
 * with a view transition, and crossfades the page when its colours change.
 * @module
 */
import { tick } from "svelte";
import { prefersReducedMotion } from "svelte/motion";
import { type Move, type Travel, travelling } from "./view-transition.ts";

// The bars that the travelling element passes under are named too, so they paint over it.
const BARS = {
    ".top-bar": "top-bar",
    ".thread-header": "thread-header",
    ".tab-bar": "tab-bar",
    ".app-shell__fab": "new-post",
};

// A link to a profile in these isn't in a row, so no avatar on the page travels from it.
const NAVS = ".tab-bar, .account-menu, .search-bar";

/** Takes the names off the elements of the transition in progress. */
let clearNames: (() => void) | undefined;
// Kit renders a navigation once its `onNavigate` promise resolves, even after a newer one, so a
// newer navigation resolves the older one's first and they render in order.
let releaseOlder: (() => void) | undefined;
// Kit doesn't pass its `popstate` event on, and runs `onNavigate` after this listener.
let browserTransition = false;
addEventListener("popstate", (event) => {
    browserTransition = "hasUAVisualTransition" in event && event.hasUAVisualTransition === true;
});

/** Whether the browser ran the transition of the last back or forward move itself. */
export const browserRanTransition = (): boolean => browserTransition;

/** Whether any of `element` is in the viewport. */
export const onScreen = (element: Element): boolean => {
    const { top, bottom, left, right } = element.getBoundingClientRect();

    return bottom > 0 && top < innerHeight && right > 0 && left < innerWidth;
};

/** The row of the post that is on screen, preferring the one `from` is in. */
const rowOf = (id: string, from?: EventTarget | null): HTMLElement | undefined => {
    const rows = [...document.querySelectorAll<HTMLElement>(`main [data-post="${CSS.escape(id)}"]`)]
        .filter(onScreen);

    return rows.find((row) => from instanceof Node && row.contains(from)) ?? rows[0];
};

// What a row of people or statuses is, which an avatar and the link clicked in it share.
const ROW = "article, li, .profile-person, .notification-request";

/**
 * The avatar of the account with `key`. A profile's header is the one on screen or none, since the
 * feed under it shows the same account's avatars. Otherwise it is an avatar on screen in the row
 * `from` is in, or else the first.
 */
const avatarOf = (key: string, from?: EventTarget | null): HTMLElement | undefined => {
    const quoted = CSS.escape(key);
    const header = document.querySelector<HTMLElement>(`main [data-avatar-header="${quoted}"]`);
    if (header !== null) return onScreen(header) ? header : undefined;

    const avatars = [...document.querySelectorAll<HTMLElement>(`main [data-avatar="${quoted}"]`)]
        .filter(onScreen);

    return avatars.find((avatar) => {
        const row = avatar.closest(ROW);

        return from instanceof Node && row !== null && row.contains(from);
    }) ?? avatars[0];
};

/** The element that travels, and the name it has in the transition. */
const elementOf = (
    travel: Travel,
    from?: EventTarget | null,
): [HTMLElement | undefined, string] =>
    "post" in travel
        ? [rowOf(travel.post, from), "post"]
        : [avatarOf(travel.avatar, from), "avatar"];

/** Whether a view transition can run: supported, on a visible page, with motion welcome. */
export const canTransition = (): boolean =>
    "startViewTransition" in document && !document.hidden && !prefersReducedMotion.current;

/** Reports why a view transition failed, unless it was only skipped. */
export const reportTransition = (error: unknown): void => {
    const skipped = error instanceof DOMException &&
        (error.name === "AbortError" || error.name === "InvalidStateError");
    if (!skipped) reportError(error);
};

let fading: ViewTransition | undefined;

/**
 * Runs `update` behind a crossfade of the whole page. While a fade plays it runs at once, since the
 * new picture is live, and so it does during a page's transition, which a fade would cut short.
 */
export const crossfade = (update: () => void): void => {
    if (
        fading !== undefined || clearNames !== undefined || !canTransition()
    ) {
        update();

        return;
    }

    const root = document.documentElement;
    root.classList.add("crossfading");
    const transition = document.startViewTransition(update);
    fading = transition;

    for (const promise of [transition.ready, transition.updateCallbackDone]) {
        promise.catch(reportTransition);
    }
    transition.finished.catch(reportTransition).finally(() => {
        root.classList.remove("crossfading");
        if (fading === transition) fading = undefined;
    });
};

/** An `onNavigate` callback that runs the transition of what travels, when the navigation has one. */
export const transitionNavigation = (
    navigation: Move & { complete: Promise<void>; event?: Event },
): Promise<void> | undefined => {
    releaseOlder?.();
    releaseOlder = undefined;

    const target = navigation.event?.target;
    const inNav = target instanceof Element && target.closest(NAVS) !== null;
    const travel = inNav ? undefined : travelling(navigation);
    // A history move the browser already animated, like a swipe back on iOS, isn't animated twice.
    if (
        travel === undefined || !canTransition() ||
        (navigation.delta !== undefined && browserTransition)
    ) return;

    clearNames?.();

    const named: HTMLElement[] = [];
    const clear = (): void => {
        for (const element of named) element.style.removeProperty("view-transition-name");
        named.length = 0;
        if (clearNames === clear) clearNames = undefined;
    };
    const name = (element: HTMLElement | null | undefined, as: string): void => {
        if (element === null || element === undefined) return;

        element.style.viewTransitionName = as;
        named.push(element);
    };

    const nameBars = (): void => {
        for (const [selector, as] of Object.entries(BARS)) {
            name(document.querySelector<HTMLElement>(selector), as);
        }
    };

    clearNames = clear;
    const [element, as] = elementOf(travel, target);
    name(element, as);
    nameBars();

    return new Promise((resolve) => {
        releaseOlder = resolve;
        const transition = document.startViewTransition(async () => {
            resolve();

            try {
                await navigation.complete;
                await tick();
            } catch {
                // Kit reports a navigation that failed or was superseded.
                return;
            }

            if (clearNames !== clear) return;

            name(elementOf(travel)[0], as);
            // Again, as the new page can have a bar that the old one hadn't.
            nameBars();
        });

        for (const promise of [transition.ready, transition.updateCallbackDone]) {
            promise.catch(reportTransition);
        }
        transition.finished.catch(reportTransition).finally(() => {
            clear();
            resolve();
        });
    });
};
