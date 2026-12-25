/**
 * Where the search field starts from as it moves: the old page's field, or the top bar's slot.
 * @module
 */
import type { Attachment } from "svelte/attachments";

/** The field on a page being left, which the next page's field starts from. */
let leaving: { readonly to: string; readonly width: number; readonly open: boolean } | undefined;

/** Remembers the field in `bar` as its page is left for `to`. A hidden one isn't remembered. */
export const leaveField = (
    bar: HTMLElement | undefined,
    to: string | undefined,
    open: boolean,
): void => {
    const width = bar?.querySelector<HTMLElement>(".search-field")?.offsetWidth;
    // The other bar, which CSS hides, must not clear what the shown one left.
    if (to === undefined || !width) return;

    leaving = { to, width, open };
};

/**
 * Starts a new page's field from the old one's width, so that it grows or shrinks. `open` is how
 * the new one ends up.
 */
export const carryField =
    (pathname: string, open: boolean): Attachment<HTMLElement> => (node: HTMLElement): void => {
        const from = leaving;
        const field = node.querySelector<HTMLElement>(".search-field");
        if (from === undefined || field === null || field.offsetWidth === 0) return;

        leaving = undefined;
        if (from.to !== pathname) return;

        field.classList.add("search-field--moves");
        field.classList.toggle("search-field--open", from.open);
        field.style.transition = "none";
        field.style.inlineSize = `${from.width}px`;
        // Lays out the old state, which the transition starts from.
        void field.offsetWidth;
        field.style.removeProperty("transition");
        field.style.removeProperty("inline-size");
        field.classList.toggle("search-field--open", open);
    };

/** Tells the phone's field where its slot ends in the top bar, which it ends on while shrunk. */
export const measureSlot = (node: HTMLElement): (() => void) | undefined => {
    const bar = node.closest<HTMLElement>(".top-bar");
    if (bar === null) return;

    const measure = (): void => {
        const outer = bar.getBoundingClientRect();
        const slot = node.getBoundingClientRect();
        if (slot.width === 0) return;

        const end = getComputedStyle(bar).direction === "rtl"
            ? slot.left - outer.left
            : outer.right - slot.right;
        node.style.setProperty("--search-bar-slot-end", `${end}px`);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    for (const child of bar.children) observer.observe(child);

    return () => observer.disconnect();
};
