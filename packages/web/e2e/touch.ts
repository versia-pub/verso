import type { Page } from "@playwright/test";

/** A point in the viewport, in CSS px. */
export type Point = { x: number; y: number };

type TouchType = "touchStart" | "touchMove" | "touchEnd" | "touchCancel";

/** The fingers on a page. */
type Touches = {
    /** One step of a gesture, for one that something happens in the middle of. */
    send: (type: TouchType, points: Point[]) => Promise<unknown>;
    /** Moves each finger from its first point to its last in `steps` steps, `wait` ms apart. */
    drag: (paths: Point[][], steps: number, wait: number) => Promise<void>;
    /** Taps twice at `point`, 100 ms apart. */
    doubleTap: (point: Point) => Promise<void>;
};

/** Fingers on the page through CDP, which Playwright's touchscreen can only tap with. */
export const touches = async (page: Page): Promise<Touches> => {
    const cdp = await page.context().newCDPSession(page);
    /** `time` is the event's `timeStamp`, in ms since the epoch, or else when the browser gets it. */
    const sendAt = (time: number | undefined, type: TouchType, points: Point[]) =>
        cdp.send("Input.dispatchTouchEvent", {
            type,
            touchPoints: points.map(({ x, y }, id) => ({ x, y, id })),
            timestamp: time === undefined ? undefined : time / 1000,
        });
    const send = (type: TouchType, points: Point[]) => sendAt(undefined, type, points);

    return {
        send,
        doubleTap: async (point: Point) => {
            const start = Date.now();
            for (const time of [start, start + 100]) {
                await sendAt(time, "touchStart", [point]);
                await sendAt(time + 20, "touchEnd", []);
            }
        },
        drag: async (paths: Point[][], steps: number, wait: number) => {
            // Fixed times, so a drag is as fast as it says on a busy machine too.
            const start = Date.now();
            const interval = Math.max(wait, 8);
            await sendAt(start, "touchStart", paths.map((path) => path[0]));
            for (let step = 1; step <= steps; step++) {
                await sendAt(
                    start + (step - 1) * interval,
                    "touchMove",
                    paths.map(([from, to]) => ({
                        x: from.x + (to.x - from.x) * step / steps,
                        y: from.y + (to.y - from.y) * step / steps,
                    })),
                );
                await page.waitForTimeout(wait);
            }
            await sendAt(start + steps * interval, "touchEnd", []);
        },
    };
};
