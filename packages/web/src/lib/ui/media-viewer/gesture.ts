/**
 * The math for zooming, panning and dragging to dismiss in the media viewer.
 * @module
 */

/** A width and height in px. */
export type Size = { width: number; height: number };

/** A point in px relative to the stage's centre, with x to the right and y down. */
export type Point = { x: number; y: number };

/** The picture's scale and the offset of its centre from the stage's centre, in px. */
export type View = { scale: number; x: number; y: number };

/** The smallest scale, where the picture fits the stage. */
export const MIN_SCALE = 1;

/** The largest scale. */
export const MAX_SCALE = 4;

/** The scale a double-tap or double-click zooms to. */
export const TAP_SCALE = 2.5;

/** The factor of one zoom button press or +/- key. */
export const STEP = 2;

/** The view of a picture that fits the stage. */
export const UNZOOMED: View = Object.freeze({ scale: 1, x: 0, y: 0 });

const SNAP = 1e-3;
const FLICK_SPEED = 0.5;
const FLICK_MIN_OFFSET = 24;
const LINE_PX = 16;
const PAGE_PX = 800;

const clampScale = (scale: number): number => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

const clampAxis = (offset: number, picture: number, stage: number, scale: number): number => {
    const limit = Math.max(0, (picture * scale - stage) / 2);

    return Math.min(limit, Math.max(-limit, offset));
};

/** The view with its scale in range and its offset kept so the picture covers the stage. */
export const clamp = (view: View, picture: Size, stage: Size): View => {
    const scale = clampScale(view.scale);

    if (scale === MIN_SCALE) return { ...UNZOOMED };

    return {
        scale,
        x: clampAxis(view.x, picture.width, stage.width, scale),
        y: clampAxis(view.y, picture.height, stage.height, scale),
    };
};

const scaleAt = (view: View, scale: number, at: Point): View => {
    const next = clampScale(scale);
    const ratio = next / view.scale;

    return {
        scale: next,
        x: at.x - (at.x - view.x) * ratio,
        y: at.y - (at.y - view.y) * ratio,
    };
};

/** The view at `scale` with the picture point under `at` kept under `at`. */
export const zoomAt = (
    view: View,
    scale: number,
    at: Point,
    picture: Size,
    stage: Size,
): View => clamp(scaleAt(view, scale, at), picture, stage);

/** The view moved by `by` px. */
export const panBy = (view: View, by: Point, picture: Size, stage: Size): View =>
    clamp({ ...view, x: view.x + by.x, y: view.y + by.y }, picture, stage);

/** The view of a pinch that began at `start`, where `ratio` is the finger distance over its start. */
export const pinch = (
    start: View,
    startMid: Point,
    mid: Point,
    ratio: number,
    picture: Size,
    stage: Size,
): View => {
    const safe = Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
    const zoomed = scaleAt(start, start.scale * safe, startMid);

    return clamp(
        { ...zoomed, x: zoomed.x + mid.x - startMid.x, y: zoomed.y + mid.y - startMid.y },
        picture,
        stage,
    );
};

/** The view after a double-tap at `at`: unzoomed when zoomed, else zoomed to {@link TAP_SCALE}. */
export const toggleAt = (view: View, at: Point, picture: Size, stage: Size): View =>
    view.scale > MIN_SCALE ? { ...UNZOOMED } : zoomAt(view, TAP_SCALE, at, picture, stage);

// A mouse wheel notch is about 100 px, which would nearly triple the scale in one go.
const WHEEL_LIMIT = 25;

/** The scale after a wheel turn of `deltaY`, not yet clamped. Negative zooms in. */
export const wheelScale = (scale: number, deltaY: number): number =>
    scale * Math.exp(-Math.min(WHEEL_LIMIT, Math.max(-WHEEL_LIMIT, deltaY)) / 100);

/** A wheel turn of `deltaY` in `deltaMode` (0 pixels, 1 lines, 2 pages) as pixels. */
export const wheelPixels = (deltaY: number, deltaMode: number): number => {
    if (deltaMode === 1) return deltaY * LINE_PX;
    if (deltaMode === 2) return deltaY * PAGE_PX;

    return deltaY;
};

/** The pixels a wheel turn scrolls on each axis. Shift turns a vertical-only turn into a horizontal one. */
export const wheelPan = (
    deltaX: number,
    deltaY: number,
    deltaMode: number,
    shift: boolean,
): Point => {
    const x = wheelPixels(deltaX, deltaMode);
    const y = wheelPixels(deltaY, deltaMode);

    return shift && deltaX === 0 ? { x: y, y: 0 } : { x, y };
};

/** The scale one zoom step in or out, clamped and snapped to {@link MIN_SCALE} when close to it. */
export const stepScale = (scale: number, direction: 1 | -1): number => {
    const next = clampScale(direction === 1 ? scale * STEP : scale / STEP);

    return next - MIN_SCALE < SNAP ? MIN_SCALE : next;
};

/** Whether a vertical drag of `offset` px released at `velocity` px/ms dismisses the viewer. */
export const dismisses = (offset: number, velocity: number, stageHeight: number): boolean => {
    if (Math.abs(offset) > stageHeight / 4) return true;

    const sameWay = Math.sign(velocity) === Math.sign(offset);

    return Math.abs(velocity) > FLICK_SPEED && sameWay && Math.abs(offset) > FLICK_MIN_OFFSET;
};

/** The ground's opacity during a drag of `offset` px, from 1 at rest to 0.3 at half the stage. */
export const groundFade = (offset: number, stageHeight: number): number => {
    if (stageHeight <= 0) return 1;

    return 1 - 0.7 * Math.min(1, Math.abs(offset) / (stageHeight / 2));
};
