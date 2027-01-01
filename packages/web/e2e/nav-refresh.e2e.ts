import type { Page } from "@playwright/test";
import { HOLD } from "../src/lib/ui/pull-refresh.ts";
import { expect, logIn, newUsername, test } from "./fixtures.ts";
import { pageHeight, scrollPageTo, scrollTop } from "./page-scroll.ts";
import {
    counted,
    expectAtRest,
    hold,
    HOME,
    indicator,
    openHome,
    openLongHome,
    settled,
    slide,
    tab,
} from "./refresh.ts";
import { touches } from "./touch.ts";

/** Clicks the nav link `name` with the page at its top, and checks that it refreshed `path`. */
const expectRefresh = async (page: Page, name: string, path: string): Promise<void> => {
    await expect(indicator(page)).toBeAttached();
    await settled(page);
    const url = page.url();
    const requests = counted(page, path);
    const release = await hold(page, `**${path}*`);

    await tab(page, name).click();

    await expect.poll(() => slide(page)).toBe(`0px ${HOLD}px`);
    await expect(indicator(page)).toBeVisible();
    release();
    await expectAtRest(page);
    expect(requests()).toBe(1);
    expect(page.url()).toBe(url);
};

// The live connection would bring what a refresh is meant to, so it gets no server.
test.beforeEach(async ({ page }) => {
    await page.routeWebSocket(/\/api\/v1\/streaming/, () => {});
    await logIn(page, newUsername("nav"));
});

test.describe("on your profile", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test("the You link refreshes at the top", async ({ page }) => {
        await tab(page, "You").click();
        await expect(page).toHaveURL(/\/@nav_[0-9a-f]+$/);

        await expectRefresh(page, "You", "/api/v1/accounts/lookup");
    });
});

for (
    const [where, options] of [
        ["phone's tab bar", { viewport: { width: 390, height: 844 }, hasTouch: true }],
        ["desktop's side nav", { viewport: { width: 1280, height: 800 } }],
    ] as const
) {
    test.describe(`in the ${where}`, () => {
        test.use(options);

        test("the Home link refreshes at the top, and only scrolls further down", async ({ page }) => {
            await openLongHome(page);
            await expectRefresh(page, "Home", HOME);
            const requests = counted(page, HOME);

            await scrollPageTo(page, 600);
            expect(await scrollTop(page)).toBeGreaterThan(200);
            await tab(page, "Home").click();

            await expect.poll(() => scrollTop(page)).toBe(0);
            expect(requests()).toBe(0);
        });

        test("the highlighted link refreshes the pages below its own", async ({ page }) => {
            for (
                const [path, name, api] of [
                    ["/explore/local", "Explore", "/api/v1/timelines/public"],
                    ["/explore/federated", "Explore", "/api/v1/timelines/public"],
                    ["/notifications/mentions", "Notifications", "/api/v2/notifications"],
                ]
            ) {
                await page.goto(path);

                await expectRefresh(page, name, api);
            }
        });

        test("the highlighted link opens its own page from one that can't refresh", async ({ page }) => {
            await page.goto("/notifications/requests");
            await expect(indicator(page)).toHaveCount(0);

            await tab(page, "Notifications").click();

            await expect(page).toHaveURL(/\/notifications$/);
        });
    });
}

test("a refresh gives a page that fits the window nothing to scroll", async ({ page }) => {
    // The window too, which a slid panel could give something to scroll.
    const height = async () => [
        await page.evaluate(() => document.documentElement.scrollHeight),
        await pageHeight(page),
    ];
    await openHome(page);
    await expect(indicator(page)).toBeAttached();
    const release = await hold(page, `**${HOME}*`);
    const before = await height();

    await tab(page, "Home").click();
    await expect.poll(() => slide(page)).toBe(`0px ${HOLD}px`);
    // The slide has a transition, which the inline style is ahead of.
    await page.waitForTimeout(400);
    const during = await height();
    release();

    expect(during).toEqual(before);
    await expectAtRest(page);
});

test.describe("on a wide touchscreen", () => {
    test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true });

    test("a pull refreshes", async ({ page }) => {
        await openHome(page);
        await expect(indicator(page)).toBeAttached();
        const requests = counted(page, HOME);
        const { drag } = await touches(page);

        await drag([[{ x: 640, y: 200 }, { x: 640, y: 500 }]], 8, 16);

        await expect.poll(requests).toBe(1);
        await expectAtRest(page);
    });
});
