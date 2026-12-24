/**
 * Focus points of media: where a crop should keep in view. Mastodon's `x` runs from -1 (left) to
 * 1 (right) and `y` from -1 (bottom) to 1 (top).
 * @module
 */

/** A focus point. */
export type Focus = { readonly x: number; readonly y: number };

/** `value` rounded to two decimals, with no negative zero. */
const round = (value: number): number => Math.round(value * 100) / 100 + 0;

const clamp = (value: number): number => round(Math.min(1, Math.max(-1, value)));

/** The focus of the point `left`, `top` pixels into a box of `width` by `height` pixels. */
export const focusAt = (left: number, top: number, width: number, height: number): Focus => ({
    x: width > 0 ? clamp((left / width) * 2 - 1) : 0,
    y: height > 0 ? clamp(1 - (top / height) * 2) : 0,
});

/** Where to draw the marker of `focus` in its box, as percentages. The centre when there is none. */
export const focusPosition = (focus: Focus | null): { left: string; top: string } => ({
    left: `${round(((focus?.x ?? 0) + 1) * 50)}%`,
    top: `${round((1 - (focus?.y ?? 0)) * 50)}%`,
});

/** A CSS `object-position` that keeps `focus` in view when an image is cropped to fit. */
export const objectPosition = (focus: Focus | null): string => {
    const { left, top } = focusPosition(focus);

    return `${left} ${top}`;
};

// The server refuses an exponent, as in `1e-7`, which another client may have left there.
const plain = (value: number): string => String(Number(value.toFixed(4)));

/** `focus` as the API takes it, or `undefined` when there is none. */
export const focusParam = (focus: Focus | null): string | undefined =>
    focus === null ? undefined : `${plain(focus.x)},${plain(focus.y)}`;

/** `focus`, or the centre, moved by `dx` and `dy` and kept within the box. */
export const nudgedFocus = (focus: Focus | null, dx: number, dy: number): Focus => ({
    x: clamp((focus?.x ?? 0) + dx),
    y: clamp((focus?.y ?? 0) + dy),
});
