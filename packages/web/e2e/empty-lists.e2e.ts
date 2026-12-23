import type { Locator } from "@playwright/test";
import { expect, logIn, newUsername, test } from "./fixtures.ts";

/** The space above and below an empty list's message, from what's above the list to the end of its box. */
const spaceAround = (box: Locator): Promise<{ above: number; below: number }> =>
    box.evaluate((element) => {
        const message = element.querySelector(".empty-state");
        const list = message?.closest(".feed-list, .paged-list-view");
        if (!message || !list) throw new Error("no empty list in the box");

        const { top, bottom } = message.getBoundingClientRect();
        const end = element.getBoundingClientRect().bottom -
            parseFloat(getComputedStyle(element).paddingBottom) -
            parseFloat(getComputedStyle(element).borderBottomWidth);

        return { above: top - list.getBoundingClientRect().top, below: end - bottom };
    });

const expectCentred = async (box: Locator): Promise<void> => {
    await expect(box.locator(".empty-state")).toBeVisible();

    const { above, below } = await spaceAround(box);

    expect(above).toBeGreaterThan(20);
    expect(Math.abs(above - below)).toBeLessThanOrEqual(1);
};

for (const width of [390, 1280]) {
    test(`an empty list's message is in the middle of its space at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        const username = newUsername("empty");
        await logIn(page, username);
        const sheet = page.getByRole("main").locator(".sheet");
        const lists = ["/", "/notifications", "/notifications/requests", `/@${username}/followers`];

        for (const path of lists) {
            await page.goto(path);
            await expectCentred(sheet);
        }
    });
}

test("the notifications panel's empty message is in the middle of its space", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await logIn(page, newUsername("empty"));

    await page.goto("/");

    await expectCentred(page.locator(".notifications-panel__scroll"));
});

test("an empty list in a short window grows its page instead of clipping", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 320 });
    const username = newUsername("empty");
    await logIn(page, username);

    await page.goto(`/@${username}/followers`);

    const sheet = page.getByRole("main").locator(".sheet");
    await expect(sheet.locator(".empty-state")).toBeVisible();
    const { above, below } = await spaceAround(sheet);
    expect(above).toBeGreaterThanOrEqual(0);
    expect(below).toBeGreaterThanOrEqual(0);
});
