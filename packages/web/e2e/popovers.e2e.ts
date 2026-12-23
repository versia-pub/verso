import type { Locator, Page } from "@playwright/test";
import { expect, logIn, newUsername, test } from "./fixtures.ts";

test.use({ viewport: { width: 1280, height: 800 } });

const settled = (page: Page) =>
    page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));

const boxOf = async (locator: Locator) => {
    await expect(locator).toBeVisible();
    await settled(locator.page());
    const box = await locator.boundingBox();
    if (box === null) throw new Error("Not on screen");

    return box;
};

test("a menu below its button and one above it are 8px from it", async ({ page }) => {
    await logIn(page, newUsername("popover"));
    const switcher = page.getByRole("main").getByRole("button", { name: /^Timeline: / });
    await switcher.click();

    const button = await boxOf(switcher);
    const below = await boxOf(page.getByRole("menu", { name: "Timelines" }));

    expect(below.y - (button.y + button.height)).toBeCloseTo(8, 0);

    await page.keyboard.press("Escape");
    const account = page.locator("header.side-nav .account-menu__button");
    await account.click();

    const opener = await boxOf(account);
    const above = await boxOf(page.getByRole("menu", { name: "Account" }));

    expect(opener.y - (above.y + above.height)).toBeCloseTo(8, 0);
});
