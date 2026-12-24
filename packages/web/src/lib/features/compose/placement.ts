import type { Attachment } from "svelte/attachments";

/** A point or edge pair to place a popover against, in viewport coordinates. */
export type Anchor = { left: number; top: number; bottom: number };

export type Size = { width: number; height: number };

/** The part of the viewport a popover may cover, by its edges. */
export type Area = { left: number; top: number; right: number; bottom: number };

/** The part of an anchor between `top` and `bottom`, or `undefined` if it is outside them. */
export const clipAnchor = (
    anchor: Anchor,
    { top, bottom }: { top: number; bottom: number },
): Anchor | undefined =>
    anchor.bottom <= top || anchor.top >= bottom ? undefined : {
        left: anchor.left,
        top: Math.max(anchor.top, top),
        bottom: Math.min(anchor.bottom, bottom),
    };

/**
 * Where a fixed popover goes next to an anchor. It starts at the anchor's left edge, stays `gap`
 * inside the area, and sits on the preferred side unless only the other one fits.
 */
export const placeNear = (
    anchor: Anchor,
    size: Size,
    area: Area,
    gap: number,
    prefer: "above" | "below",
): { left: number; top: number } => {
    const left = Math.max(area.left + gap, Math.min(anchor.left, area.right - size.width - gap));
    const above = anchor.top - size.height - gap;
    const below = anchor.bottom + gap;
    const aboveFits = above >= area.top + gap;
    const belowFits = below + size.height <= area.bottom;
    // Where neither side fits, it covers the anchor.
    const lowest = Math.max(area.top + gap, area.bottom - size.height - gap);

    if (aboveFits && (prefer === "above" || !belowFits)) return { left, top: above };

    return { left, top: belowFits ? below : lowest };
};

/** The distance from the anchor, and the least left to the safe area's edge. */
const GAP = 8;

/** The viewport without a phone's notch, status bar and home indicator, as `element` sees it. */
const safeArea = (element: Element): Area => {
    const style = getComputedStyle(element);
    const inset = (side: keyof Area) => parseFloat(style.getPropertyValue(`--safe-${side}`)) || 0;

    return {
        left: inset("left"),
        top: inset("top"),
        right: innerWidth - inset("right"),
        bottom: innerHeight - inset("bottom"),
    };
};

/**
 * Shows a manual popover next to an anchor in the composer's body, and keeps it there while that
 * scrolls or resizes. It hides without an anchor, or while the anchor is scrolled out of view.
 */
export const floatNear = (
    getAnchor: () => Anchor | undefined,
    prefer: "above" | "below",
    getEditor: () => Element | undefined,
): Attachment<HTMLElement> =>
(popover) => {
    const editor = getEditor();
    // The text scrolls in its own box once the viewer has set its height, and in the body until then.
    const views = [".composer-body", ".composer-body__text"]
        .map((view) => editor?.closest(view) ?? null)
        .filter((view) => view !== null);

    const place = (): boolean => {
        const whole = getAnchor();
        popover.togglePopover(whole !== undefined);
        if (whole === undefined) return false;

        const anchor = views.reduce<Anchor | undefined>(
            (seen, view) => seen && clipAnchor(seen, view.getBoundingClientRect()),
            whole,
        );
        // `inert` would take focus from a link's address being typed.
        popover.inert = anchor === undefined && !popover.contains(document.activeElement);
        popover.style.opacity = anchor === undefined ? "0" : "";
        popover.style.pointerEvents = anchor === undefined ? "none" : "";
        if (anchor === undefined) return true;

        const { left, top } = placeNear(
            anchor,
            { width: popover.offsetWidth, height: popover.offsetHeight },
            safeArea(popover),
            GAP,
            prefer,
        );
        popover.style.left = `${left}px`;
        popover.style.top = `${top}px`;

        return true;
    };

    if (!place()) return;

    const observer = new ResizeObserver(place);
    observer.observe(popover);
    if (editor !== undefined) observer.observe(editor);
    for (const view of views) observer.observe(view);
    addEventListener("resize", place);
    // The views scroll inside the dialog, and scroll doesn't bubble.
    document.addEventListener("scroll", place, { capture: true, passive: true });

    return () => {
        observer.disconnect();
        removeEventListener("resize", place);
        document.removeEventListener("scroll", place, { capture: true });
    };
};
