import type { Locator, Page } from "@playwright/test";
import { expect, logIn, newUsername, test } from "./fixtures.ts";
import { withMedia } from "./media-fixtures.ts";

// Headless Chromium hides scrollbars, which would leave no gutter beside a dialog.
test.use({
    viewport: { width: 1280, height: 800 },
    launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] },
});

const settled = (page: Page) =>
    page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));

const boxOf = async (locator: Locator) => {
    await expect(locator).toBeVisible();
    await settled(locator.page());
    const box = await locator.boundingBox();
    if (box === null) throw new Error("Not on screen");

    return box;
};

/** The colours of a screenshot of the window at each point. */
const coloursAt = async (page: Page, points: [x: number, y: number][]): Promise<number[][]> => {
    await settled(page);
    const png = (await page.screenshot()).toString("base64");

    return page.evaluate(async ({ png, points }) => {
        const bytes = Uint8Array.from(atob(png), (char) => char.charCodeAt(0));
        const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
        const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
        if (context === null) throw new Error("No canvas");

        context.drawImage(image, 0, 0);

        return points.map(([x, y]) => [...context.getImageData(x, y, 1, 1).data]);
    }, { png, points });
};

/** Expects the scrollbar's gutter to have the colour of the page left of it, and returns it. */
const expectEvenGutter = async (page: Page): Promise<number[]> => {
    // The root's `clientWidth` counts the gutter while the page doesn't scroll, the body's doesn't.
    const { width, height, content } = await page.evaluate(() => ({
        width: innerWidth,
        height: innerHeight,
        content: document.body.clientWidth,
    }));
    expect(width - content).toBeGreaterThan(8);

    const [gutter, beside] = await coloursAt(page, [
        [width - 8, height - 8],
        [content - 8, height - 8],
    ]);
    // A layer of scrim may round a channel differently.
    for (const [channel, value] of gutter.entries()) {
        expect(Math.abs(value - beside[channel]), `${gutter} beside ${beside}`)
            .toBeLessThanOrEqual(1);
    }

    return gutter;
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

test("the scrollbar's gutter is dimmed with the page beside a dialog and a sheet over it", async ({ page }) => {
    const composer = await withMedia(page, "gutter");

    const dimmed = await expectEvenGutter(page);

    await composer.getByRole("button", { name: "Image 1, no description" }).click();
    await page.getByRole("menuitem", { name: "Add description" }).click();
    await expect(page.getByRole("dialog", { name: "Describe image 1" })).toBeVisible();

    const dimmer = await expectEvenGutter(page);

    expect(dimmer[0]).toBeLessThan(dimmed[0]);
});
