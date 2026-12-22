/**
 * What the tests of a page's refresh look at and set up.
 * @module
 */
import type { Locator, Page, Request } from "@playwright/test";
import { expect, post, tokenOf } from "./fixtures.ts";

export const HOME = "/api/v1/timelines/home";

const sheet = (page: Page) => page.locator("main > .sheet");
export const indicator = (page: Page): Locator => page.locator(".pull-refresh");
export const tab = (page: Page, name: string): Locator =>
    page.getByRole("navigation", { name: "Main" }).getByRole("link", { name });
export const article = (page: Page, text: string): Locator =>
    page.getByRole("article").filter({ hasText: text });
export const scrollY = (page: Page): Promise<number> => page.evaluate(() => globalThis.scrollY);
export const slide = (page: Page): Promise<string> =>
    sheet(page).evaluate((element) => element.style.translate);

/** Whether `request` asks for the newest page of `path`, not one before or after what is held. */
const isNewest = (request: Request, path: string | RegExp): boolean => {
    const { pathname, searchParams } = new URL(request.url());
    const paged = ["max_id", "min_id", "since_id"].some((name) => searchParams.has(name));

    return !paged && (typeof path === "string" ? pathname === path : path.test(pathname));
};

/** Counts the requests for the newest page of `path` from now on. */
export const counted = (page: Page, path: string | RegExp): () => number => {
    let count = 0;
    page.on("request", (request) => {
        if (isNewest(request, path)) count++;
    });

    return () => count;
};

/** Holds the requests under `glob` until the returned function is called. */
export const hold = async (page: Page, glob: string): Promise<() => void> => {
    const released = Promise.withResolvers<void>();
    await page.route(glob, async (route) => {
        await released.promise;
        await route.continue();
    });

    return released.resolve;
};

/** Whether nothing a pull moves or draws has a style left on it. */
export const expectAtRest = async (page: Page): Promise<void> => {
    await expect.poll(() =>
        page.evaluate(() =>
            [...document.querySelectorAll("main > *:not(.app-shell__fab)")]
                .map((element) => element.getAttribute("style") ?? "")
                .join("")
        )
    ).toBe("");
};

/** Waits for what `page` loads as it opens, which for an empty feed is its newest page twice. */
export const settled = (page: Page): Promise<void> => page.waitForLoadState("networkidle");

/** Posts `count` statuses, kept off the public timelines that other tests read, and opens Home. */
export const openLongHome = async (page: Page, count = 12): Promise<string> => {
    const token = await tokenOf(page);
    const tag = crypto.randomUUID().slice(0, 8);
    for (let i = 0; i < count; i++) {
        await post(page, token, `${tag} number ${i}`, { visibility: "private" });
    }
    await page.goto("/");
    await expect(article(page, `${tag} number ${count - 1}`)).toBeVisible();
    await settled(page);

    return tag;
};

/** Opens Home with one post on it, and gives the post's text. */
export const openHome = async (page: Page): Promise<string> =>
    `${await openLongHome(page, 1)} number 0`;
