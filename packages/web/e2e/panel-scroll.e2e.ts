import type { Page } from "@playwright/test";
import { expect, logIn, newUsername, post, test, tokenOf } from "./fixtures.ts";
import { expectSaved } from "./launch-fixtures.ts";
import { likeAll } from "./notification-fixtures.ts";
import { BOX, nextFrames, scrollPageTo, scrollTop } from "./page-scroll.ts";
import { openLongHome, settled } from "./refresh.ts";

const box = (page: Page) => page.locator(BOX);

/** The id of a post that shows whole inside the panel, or "". */
const inView = (page: Page): Promise<string> =>
    box(page).evaluate((scroller) => {
        const panel = scroller.getBoundingClientRect();

        return [...scroller.querySelectorAll<HTMLElement>(".timeline__item [data-post]")]
            .find((layout) => {
                const { top, bottom } = layout.getBoundingClientRect();

                return top >= panel.top && bottom <= panel.bottom;
            })?.dataset.post ?? "";
    });

const expectPlace = (page: Page, place: number): Promise<void> =>
    expect.poll(async () => Math.abs(await scrollTop(page) - place)).toBeLessThanOrEqual(4);

test.beforeEach(async ({ page }) => {
    await logIn(page, newUsername("panel"));
});

test.describe("on a wide screen", () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test("Back returns to the same place in Home, also after Forward", async ({ page }) => {
        await openLongHome(page, 20);
        await scrollPageTo(page, "middle");
        await expect.poll(() => inView(page)).not.toBe("");
        const id = await inView(page);
        const place = await scrollTop(page);
        expect(place).toBeGreaterThan(200);

        await page.locator(`[data-post="${id}"]`).getByRole("link", { name: /, posted / })
            .first().click();
        await expect(page).toHaveURL(new RegExp(`/${id}$`));
        await expect(page.locator(".thread-page")).toBeVisible();
        await page.goBack();

        await expect(page).toHaveURL(/\/$/);
        await expectPlace(page, place);
        await settled(page);

        await page.goForward();
        await expect(page).toHaveURL(new RegExp(`/${id}$`));
        await expect(page.locator(".thread-page")).toBeVisible();
        await page.goBack();

        await expect(page).toHaveURL(/\/$/);
        await expectPlace(page, place);
    });

    test("a reload returns to the place in Home", async ({ page }) => {
        const token = await tokenOf(page);
        const lines = Array.from({ length: 12 }, (_, i) => `Line ${i}`).join("\n\n");
        for (let i = 0; i < 6; i++) await post(page, token, `Tall ${i}\n\n${lines}`);
        await page.goto("/");
        // The saved posts make the page tall as soon as it opens.
        await expectSaved(page, "Tall 0", "Tall 5");
        await scrollPageTo(page, 700);
        await nextFrames(page);

        await page.reload();

        await expectPlace(page, 700);
    });

    test("PageDown scrolls a page just opened, but not under the composer", async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await openLongHome(page);

        await page.keyboard.press("PageDown");

        await expect.poll(() => scrollTop(page)).toBeGreaterThan(0);

        await scrollPageTo(page, 0);
        await page.getByRole("banner").getByRole("button", { name: "New post" }).click();
        await expect(page.getByRole("dialog", { name: "New post" })).toBeVisible();
        // Out of the editor, where the key would move the caret.
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

        await page.keyboard.press("PageDown");
        await nextFrames(page);

        expect(await scrollTop(page)).toBe(0);
    });

    test("Shift+Tab back through a feed never puts the focus behind the bar", async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 500 });
        await openLongHome(page);
        await scrollPageTo(page, "end");
        await page.locator(".timeline__item").last().getByRole("button").last().focus();
        await nextFrames(page);
        const start = await scrollTop(page);
        const hidden: string[] = [];

        for (let i = 0; i < 40; i++) {
            await page.keyboard.press("Shift+Tab");
            await nextFrames(page);
            const behind = await box(page).evaluate((scroller) => {
                const focused = document.activeElement;
                if (focused === null || !scroller.contains(focused)) return null;

                const above = scroller.getBoundingClientRect().top -
                    focused.getBoundingClientRect().top;

                return above > 1 ? focused.outerHTML.slice(0, 80) : null;
            });
            if (behind !== null) hidden.push(behind);
        }

        expect(hidden).toEqual([]);
        expect(await scrollTop(page)).toBeLessThan(start - 200);
    });

    test("narrowing to a phone's width stays scrolled down", async ({ page }) => {
        await openLongHome(page, 20);
        await scrollPageTo(page, 600);
        await nextFrames(page);

        await page.setViewportSize({ width: 390, height: 800 });

        await expect.poll(() => page.evaluate(() => globalThis.scrollY)).toBeGreaterThan(300);
    });
});

test("a wheel over the margin scrolls the page, and one over the notifications doesn't", async ({ page, browser }) => {
    await page.setViewportSize({ width: 1280, height: 500 });
    const token = await tokenOf(page);
    const ids: string[] = [];
    for (let i = 0; i < 10; i++) {
        ids.push((await post(page, token, `Liked ${i}`, { visibility: "unlisted" })).id);
    }
    await likeAll(browser, ids);
    await page.goto("/");
    const notifications = page.locator(".notifications-panel__scroll");
    await expect.poll(() =>
        notifications.evaluate((element) => element.scrollHeight - element.clientHeight)
    ).toBeGreaterThan(50);
    await settled(page);

    await page.mouse.move(2, 300);
    await page.mouse.wheel(0, 200);

    await expect.poll(() => scrollTop(page)).toBeGreaterThan(0);
    const place = await scrollTop(page);

    await notifications.hover();
    await page.mouse.wheel(0, 200);

    await expect.poll(() => notifications.evaluate((element) => element.scrollTop))
        .toBeGreaterThan(0);
    await nextFrames(page);
    expect(await scrollTop(page)).toBe(place);
});

test("on a phone the window scrolls, not the panel", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openLongHome(page);

    await page.mouse.move(195, 400);
    await page.mouse.wheel(0, 300);

    await expect.poll(() => page.evaluate(() => globalThis.scrollY)).toBeGreaterThan(0);
    expect(await box(page).evaluate((element) => element.scrollTop)).toBe(0);
});
