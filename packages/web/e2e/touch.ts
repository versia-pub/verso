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
};

/** Fingers on the page through CDP, which Playwright's touchscreen can only tap with. */
export const touches = async (page: Page): Promise<Touches> => {
    const cdp = await page.context().newCDPSession(page);
    const send = (type: TouchType, points: Point[]) =>
        cdp.send("Input.dispatchTouchEvent", {
            type,
            touchPoints: points.map(({ x, y }, id) => ({ x, y, id })),
        });

    return {
        send,
        drag: async (paths: Point[][], steps: number, wait: number) => {
            await send("touchStart", paths.map((path) => path[0]));
            for (let step = 1; step <= steps; step++) {
                await send(
                    "touchMove",
                    paths.map(([from, to]) => ({
                        x: from.x + (to.x - from.x) * step / steps,
                        y: from.y + (to.y - from.y) * step / steps,
                    })),
                );
                await page.waitForTimeout(wait);
            }
            await send("touchEnd", []);
        },
    };
};
