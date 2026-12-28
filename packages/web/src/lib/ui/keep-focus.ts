import type { Attachment } from "svelte/attachments";

/**
 * Moves focus to `fallback` when the element goes while focus is inside it, since focus would
 * otherwise fall to the page.
 */
export const keepFocus = (fallback: () => HTMLElement | undefined): Attachment => (element) => {
    let held = element.contains(document.activeElement);

    const enter = (): void => {
        held = true;
    };
    // Checked later, since removing the focused element can fire this before the teardown.
    // An outroing element is `inert`, which blurs focus before the teardown.
    const leave = (): void =>
        queueMicrotask(() => {
            held = element.contains(document.activeElement) || element.closest("[inert]") !== null;
        });
    element.addEventListener("focusin", enter);
    element.addEventListener("focusout", leave);

    return () => {
        element.removeEventListener("focusin", enter);
        element.removeEventListener("focusout", leave);
        if (!held) return;

        // After the update that removed the element, so `fallback` can be a new element.
        queueMicrotask(() => {
            const active = document.activeElement;
            if (active === null || active === document.body) {
                fallback()?.focus({ preventScroll: true });
            }
        });
    };
};

/** Focuses `element` without scrolling, also one like a list item that can't take focus by itself. */
export const focusOn = (element: HTMLElement): void => {
    if (element.tabIndex < 0) element.tabIndex = -1;
    element.focus({ preventScroll: true });
};

/** Moves focus from a row that goes to its list, or to the main content if the list goes too. */
export const keepRowFocus = (row: Element): ReturnType<Attachment> => {
    const list = row.closest("ol");

    return keepFocus(() => list?.isConnected ? list : document.getElementById("main") ?? undefined)(
        row,
    );
};
