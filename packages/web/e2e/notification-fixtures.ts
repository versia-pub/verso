/**
 * What the specs of the notifications share.
 * @module
 */
import type { Browser, Page } from "@playwright/test";
import { expect, logIn, newUsername, tokenOf } from "./fixtures.ts";

/** Has a new account like each of `ids`, one notification each. */
export const likeAll = async (browser: Browser, ids: readonly string[]): Promise<void> => {
    const other = await browser.newPage();
    await logIn(other, newUsername("liker"));
    const headers = { Authorization: `Bearer ${await tokenOf(other)}` };

    for (const id of ids) {
        expect((await other.request.post(`/api/v1/statuses/${id}/favourite`, { headers })).ok())
            .toBe(true);
    }

    await other.close();
};

/** The id the server holds as the notifications marker, or undefined. */
export const markerOf = async (page: Page): Promise<string | undefined> => {
    const response = await page.request.get("/api/v1/markers?timeline[]=notifications", {
        headers: { Authorization: `Bearer ${await tokenOf(page)}` },
    });
    const body = await response.json();

    return body.notifications?.last_read_id;
};

/** Brings the page to the front and waits until the document reports focus, which seeing needs. */
export const focus = async (page: Page): Promise<void> => {
    await page.bringToFront();
    await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(true);
};

/** Resolves once the page subscribes to the user stream, so what happens after it arrives live. Call before navigating. */
export const subscribed = (page: Page): Promise<void> =>
    new Promise((resolve) => {
        page.on("websocket", (socket) =>
            socket.on("framesent", ({ payload }) => {
                const message = JSON.parse(String(payload));
                if (message.type === "subscribe" && message.stream === "user") resolve();
            }));
    });
