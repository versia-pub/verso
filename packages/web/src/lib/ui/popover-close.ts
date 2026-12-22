/**
 * What closes a popover menu besides the browser's light dismiss.
 * @module
 */
import type { Attachment } from "svelte/attachments";
import { BASE } from "./motion.ts";

const swallow = (event: Event): void => {
    event.preventDefault();
    event.stopPropagation();
};

/** Closes the popover once a link or button in it is used, unless it is inside `data-keep-open`. */
export const closeOnPick = (popover: HTMLElement): () => void => {
    // Native popovers stay open when a link inside them is followed.
    const onclick = (event: Event): void => {
        if (
            event.target instanceof Element &&
            event.target.closest('a, button:not([aria-disabled="true"])') !== null &&
            event.target.closest("[data-keep-open]") === null
        ) {
            popover.hidePopover();
        }
    };
    popover.addEventListener("click", onclick);

    return () => popover.removeEventListener("click", onclick);
};

/** Closes a popover that is a bottom sheet's scrim on a tap outside the sheet. */
export const closeOnScrim = (isSheet: () => boolean): Attachment<HTMLElement> => (popover) => {
    // A drag out from inside ends in a click on the popover too.
    let pressed = false;
    const onpointerdown = (event: Event): void => {
        pressed = event.target === popover;
    };
    const onclick = (event: Event): void => {
        if (!pressed || event.target !== popover || !isSheet()) return;

        // The menu may sit in something that opens on a click, like a post card.
        event.stopPropagation();
        popover.hidePopover();
        // The browser sends clicks through a scrim that is fading out, like the second of a double tap.
        document.addEventListener("click", swallow, {
            capture: true,
            signal: AbortSignal.timeout(BASE),
        });
    };
    popover.addEventListener("pointerdown", onpointerdown);
    popover.addEventListener("click", onclick);

    return () => {
        popover.removeEventListener("pointerdown", onpointerdown);
        popover.removeEventListener("click", onclick);
    };
};

/** Closes a popover that is a bottom sheet once focus moves out of it, to what it may cover. */
export const closeOnLeave = (isSheet: () => boolean): Attachment<HTMLElement> => (popover) => {
    const onfocusout = ({ relatedTarget }: FocusEvent): void => {
        // There is no related target when the window loses focus or a focused element is removed.
        if (!(relatedTarget instanceof Node) || popover.contains(relatedTarget)) return;

        if (isSheet()) popover.hidePopover();
    };
    popover.addEventListener("focusout", onfocusout);

    return () => popover.removeEventListener("focusout", onfocusout);
};
