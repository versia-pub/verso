/** A point or edge pair to place a popover against, in viewport coordinates. */
export type Anchor = { left: number; top: number; bottom: number };

export type Size = { width: number; height: number };

/**
 * Where a fixed popover goes next to an anchor. It starts at the anchor's left edge, stays `gap`
 * inside the viewport, and sits on the preferred side unless that doesn't fit.
 */
export const placeNear = (
    anchor: Anchor,
    size: Size,
    viewport: Size,
    gap: number,
    prefer: "above" | "below",
): { left: number; top: number } => {
    const left = Math.max(gap, Math.min(anchor.left, viewport.width - size.width - gap));
    const above = anchor.top - size.height - gap;
    const below = anchor.bottom + gap;
    const aboveFits = above >= gap;
    const belowFits = below + size.height <= viewport.height;

    if (prefer === "above") return { left, top: aboveFits ? above : below };

    return { left, top: !belowFits && aboveFits ? above : below };
};
