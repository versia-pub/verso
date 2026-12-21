/**
 * The pointer and wheel gestures of the media viewer: pinch, pan, double-tap and drag to dismiss.
 * @module
 */

import type { Attachment } from "svelte/attachments";
import {
    clamp,
    dismisses,
    MIN_SCALE,
    panBy,
    pinch,
    type Point,
    type Size,
    toggleAt,
    type View,
    wheelPan,
    wheelPixels,
    wheelScale,
    zoomAt,
} from "./gesture.ts";

const FRAME = ".media-viewer__frame";
// Presses on these belong to the control.
const CONTROLS = "button, a, video[controls]";
// Movement under this is still a tap, and over it picks the axis of a drag.
const SLOP = 8;
const TAP_MS = 300;
const TAP_DISTANCE = 24;
const VELOCITY_MS = 100;

/** A pointer position at a time, along one axis. */
export type Sample = { time: number; offset: number };

/** Where and when a tap ended. */
export type Tap = { time: number; x: number; y: number };

/** The speed in px/ms over the samples of the last 100 ms before `now`, or 0 with under two. */
export const velocityOf = (samples: Sample[], now: number): number => {
    const recent = samples.filter(({ time }) => now - time <= VELOCITY_MS);
    const first = recent[0];
    const last = recent[recent.length - 1];

    if (first === undefined || last === undefined || last.time <= first.time) return 0;

    return (last.offset - first.offset) / (last.time - first.time);
};

/** Whether `next` follows `previous` closely enough in time and place to be a double-tap. */
export const isDoubleTap = (previous: Tap | undefined, next: Tap): boolean =>
    previous !== undefined && next.time - previous.time <= TAP_MS &&
    Math.hypot(next.x - previous.x, next.y - previous.y) <= TAP_DISTANCE;

/** The axis a drag of `dx` and `dy` px has taken, or `undefined` while it is too short to tell. */
export const lockAxis = (dx: number, dy: number): "x" | "y" | undefined => {
    if (Math.hypot(dx, dy) < SLOP) return undefined;

    return Math.abs(dy) > Math.abs(dx) ? "y" : "x";
};

/** What a key does to the zoom, or `undefined` for any other key. */
export const zoomKey = (key: string): "in" | "out" | "reset" | undefined => {
    if (key === "+" || key === "=") return "in";
    if (key === "-") return "out";
    if (key === "0") return "reset";

    return undefined;
};

/** The sizes and centre, in px, that the zoom math of a slide needs. */
export type Geometry = { centre: Point; stage: Size; picture: Size };

/** The stage is the slide's content box, and the picture is the frame before it is transformed. */
export const geometryOf = (slide: HTMLElement): Geometry | undefined => {
    const frame = slide.querySelector<HTMLElement>(FRAME);
    if (frame === null) return undefined;

    const box = slide.getBoundingClientRect();
    const style = getComputedStyle(slide);
    const padding = (a: string, b: string): number => parseFloat(a) + parseFloat(b);

    return {
        centre: { x: box.left + box.width / 2, y: box.top + box.height / 2 },
        stage: {
            width: slide.clientWidth - padding(style.paddingLeft, style.paddingRight),
            height: slide.clientHeight - padding(style.paddingTop, style.paddingBottom),
        },
        picture: { width: frame.offsetWidth, height: frame.offsetHeight },
    };
};

/** What the gestures read and change in the viewer. */
export type Host = {
    /** The current slide, whose content box is the stage. */
    slide: () => HTMLElement | undefined;
    view: () => View;
    setView: (view: View) => void;
    /** The vertical offset of a dismiss drag. */
    setDrag: (drag: number) => void;
    /** Turns on the transition for the next change of the view or drag, and off for a live one. */
    settle: (on: boolean) => void;
    /** Closes the viewer, leaving the picture where the drag put it. */
    dismiss: () => void;
    /** A gesture has moved too far for the click that ends it to count as a press. */
    moved: () => void;
};

type Finger = {
    x: number;
    y: number;
    startX: number;
    startY: number;
    mouse: boolean;
    tap: boolean;
    far: boolean;
};

// Safari's trackpad pinch. TypeScript's DOM types don't have it.
type GestureEvent = UIEvent & { scale: number; clientX: number; clientY: number };

type Mode = "idle" | "undecided" | "pan" | "pinch" | "dismiss" | "scroll";

/** Pinch, pan, double-tap, double-click, drag to dismiss, wheel zoom and wheel pan on the stage. */
export const gestures = (host: Host): Attachment<HTMLElement> => (stage) => {
    const fingers = new Map<number, Finger>();
    let mode: Mode = "idle";
    let pinchStart: { view: View; mid: Point; distance: number } | undefined;
    let samples: Sample[] = [];
    let offset = 0;
    let lastTap: Tap | undefined;
    let reported = false;
    // Whether the last press was a mouse click that has not moved, which a `dblclick` can follow.
    let mouseClick = false;
    let gestureStart: { view: View; at: Point } | undefined;

    const geometry = (): Geometry | undefined => {
        const slide = host.slide();

        return slide === undefined ? undefined : geometryOf(slide);
    };

    const at = (geo: Geometry, x: number, y: number): Point => ({
        x: x - geo.centre.x,
        y: y - geo.centre.y,
    });

    const measure = (): { distance: number; x: number; y: number } => {
        const [a, b] = [...fingers.values()];
        if (a === undefined || b === undefined) return { distance: 1, x: 0, y: 0 };

        return {
            distance: Math.hypot(a.x - b.x, a.y - b.y),
            x: (a.x + b.x) / 2,
            y: (a.y + b.y) / 2,
        };
    };

    const toggle = (geo: Geometry, x: number, y: number): void => {
        host.settle(true);
        host.setView(toggleAt(host.view(), at(geo, x, y), geo.picture, geo.stage));
    };

    const ondown = (event: PointerEvent): void => {
        const target = event.target;
        if (!(target instanceof Element) || target.closest(CONTROLS) !== null) return;
        if (event.pointerType === "mouse" && (event.button !== 0 || fingers.size > 0)) return;
        if (fingers.size >= 2) return;

        const geo = geometry();
        if (geo === undefined) return;

        mouseClick = event.pointerType === "mouse";
        host.settle(false);
        // Capture ends the press at the stage wherever it is released.
        stage.setPointerCapture(event.pointerId);
        fingers.set(event.pointerId, {
            x: event.clientX,
            y: event.clientY,
            startX: event.clientX,
            startY: event.clientY,
            mouse: event.pointerType === "mouse",
            tap: event.pointerType !== "mouse" && target.closest(FRAME) !== null,
            far: false,
        });

        if (fingers.size === 2) {
            if (mode === "dismiss") host.setDrag(0);
            for (const other of fingers.values()) other.tap = false;

            const { distance, x, y } = measure();
            pinchStart = { view: host.view(), mid: at(geo, x, y), distance };
            mode = "pinch";
            lastTap = undefined;
        } else if (host.view().scale > MIN_SCALE) {
            mode = "pan";
        } else {
            mode = event.pointerType === "mouse" ? "idle" : "undecided";
        }
    };

    const onmove = (event: PointerEvent): void => {
        const finger = fingers.get(event.pointerId);
        const geo = geometry();
        if (finger === undefined || geo === undefined) return;

        const by = { x: event.clientX - finger.x, y: event.clientY - finger.y };
        finger.x = event.clientX;
        finger.y = event.clientY;

        const dx = event.clientX - finger.startX;
        const dy = event.clientY - finger.startY;
        if (Math.hypot(dx, dy) > SLOP) {
            finger.far = true;
            mouseClick = false;
            lastTap = undefined;
            if (!reported) host.moved();
            reported = true;
        }

        if (mode === "undecided") {
            const axis = lockAxis(dx, dy);
            if (axis === "y") {
                mode = "dismiss";
                samples = [];
                lastTap = undefined;
            } else if (axis === "x") {
                mode = "scroll";
            }
        }

        if (mode === "pinch" && pinchStart !== undefined) {
            const { distance, x, y } = measure();
            host.setView(
                pinch(
                    pinchStart.view,
                    pinchStart.mid,
                    at(geo, x, y),
                    distance / pinchStart.distance,
                    geo.picture,
                    geo.stage,
                ),
            );
        } else if (mode === "pan") {
            host.setView(panBy(host.view(), by, geo.picture, geo.stage));
        } else if (mode === "dismiss") {
            offset = dy;
            samples = [...samples.slice(-9), { time: event.timeStamp, offset }];
            host.setDrag(offset);
        }
    };

    const onend = (event: PointerEvent): void => {
        const finger = fingers.get(event.pointerId);
        if (finger === undefined) return;

        fingers.delete(event.pointerId);
        const cancelled = event.type !== "pointerup";

        if (mode === "dismiss") {
            const velocity = cancelled ? 0 : velocityOf(samples, event.timeStamp);
            if (!cancelled && dismisses(offset, velocity, stage.clientHeight)) {
                host.dismiss();
            } else {
                host.settle(true);
                host.setDrag(0);
            }
        } else if (mode === "pinch") {
            // The finger left on the picture carries on as a pan.
            mode = fingers.size > 0 && host.view().scale > MIN_SCALE ? "pan" : "idle";
        } else if (finger.tap && !finger.far && !cancelled) {
            const tap = { time: event.timeStamp, x: event.clientX, y: event.clientY };
            const geo = geometry();

            if (geo !== undefined && isDoubleTap(lastTap, tap)) {
                lastTap = undefined;
                toggle(geo, tap.x, tap.y);
            } else {
                lastTap = tap;
            }
        }

        if (fingers.size === 0) {
            mode = "idle";
            reported = false;
            offset = 0;
        }
    };

    // A mouse's `dblclick` targets the stage once the press is captured, so the picture is hit by position.
    const ondblclick = (event: MouseEvent): void => {
        const target = event.target;
        if (!mouseClick || (target instanceof Element && target.closest(CONTROLS) !== null)) return;

        const frame = host.slide()?.querySelector<HTMLElement>(FRAME) ?? undefined;
        const geo = geometry();
        if (frame === undefined || geo === undefined) return;

        const box = frame.getBoundingClientRect();
        const inside = event.clientX >= box.left && event.clientX <= box.right &&
            event.clientY >= box.top && event.clientY <= box.bottom;
        if (inside) toggle(geo, event.clientX, event.clientY);
    };

    // A pinch on a trackpad arrives as Ctrl and wheel, which the page would zoom by without this.
    const onwheel = (event: WheelEvent): void => {
        const zoomed = host.view().scale > MIN_SCALE;
        if (!event.ctrlKey && !zoomed) return;

        event.preventDefault();

        const geo = geometry();
        if (geo === undefined) return;

        host.settle(false);

        if (!event.ctrlKey) {
            const by = wheelPan(event.deltaX, event.deltaY, event.deltaMode, event.shiftKey);
            host.setView(panBy(host.view(), { x: -by.x, y: -by.y }, geo.picture, geo.stage));

            return;
        }

        host.setView(
            zoomAt(
                host.view(),
                wheelScale(host.view().scale, wheelPixels(event.deltaY, event.deltaMode)),
                at(geo, event.clientX, event.clientY),
                geo.picture,
                geo.stage,
            ),
        );
    };

    // iOS Safari fires these for a touch pinch too, which the pointers already handle.
    const touching = (): boolean => [...fingers.values()].some(({ mouse }) => !mouse);

    const ongesturestart = (event: Event): void => {
        if (touching()) return;

        event.preventDefault();

        const { clientX, clientY } = event as GestureEvent;
        const geo = geometry();
        gestureStart = geo === undefined
            ? undefined
            : { view: host.view(), at: at(geo, clientX, clientY) };
    };

    const ongesturechange = (event: Event): void => {
        if (touching()) return;

        event.preventDefault();

        const geo = geometry();
        if (gestureStart === undefined || geo === undefined) return;

        host.settle(false);
        host.setView(
            zoomAt(
                gestureStart.view,
                gestureStart.view.scale * (event as GestureEvent).scale,
                gestureStart.at,
                geo.picture,
                geo.stage,
            ),
        );
    };

    const ongestureend = (): void => {
        gestureStart = undefined;
    };

    // The browser would drag the picture away from under a mouse pan.
    const ondragstart = (event: Event): void => event.preventDefault();

    stage.addEventListener("pointerdown", ondown);
    stage.addEventListener("pointermove", onmove);
    stage.addEventListener("pointerup", onend);
    stage.addEventListener("pointercancel", onend);
    stage.addEventListener("lostpointercapture", onend);
    stage.addEventListener("dblclick", ondblclick);
    stage.addEventListener("wheel", onwheel, { passive: false });
    stage.addEventListener("gesturestart", ongesturestart);
    stage.addEventListener("gesturechange", ongesturechange);
    stage.addEventListener("gestureend", ongestureend);
    stage.addEventListener("dragstart", ondragstart);

    return () => {
        stage.removeEventListener("pointerdown", ondown);
        stage.removeEventListener("pointermove", onmove);
        stage.removeEventListener("pointerup", onend);
        stage.removeEventListener("pointercancel", onend);
        stage.removeEventListener("lostpointercapture", onend);
        stage.removeEventListener("dblclick", ondblclick);
        stage.removeEventListener("wheel", onwheel);
        stage.removeEventListener("gesturestart", ongesturestart);
        stage.removeEventListener("gesturechange", ongesturechange);
        stage.removeEventListener("gestureend", ongestureend);
        stage.removeEventListener("dragstart", ondragstart);
    };
};

/** Keeps the view in range when the slide or its picture changes size. */
export const fitted = (host: Host): Attachment<HTMLElement> => () => {
    const slide = host.slide();
    const frame = slide?.querySelector<HTMLElement>(FRAME) ?? undefined;
    if (slide === undefined || frame === undefined) return;

    const observer = new ResizeObserver(() => {
        const geo = geometryOf(slide);
        if (geo === undefined) return;

        const view = host.view();
        const next = clamp(view, geo.picture, geo.stage);
        if (next.scale !== view.scale || next.x !== view.x || next.y !== view.y) host.setView(next);
    });
    observer.observe(slide);
    observer.observe(frame);

    return () => observer.disconnect();
};
