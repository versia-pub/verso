import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { logInLister } from "./lists-fixtures.ts";
import { settled, withMedia } from "./media-fixtures.ts";

// Headless Chromium hides scrollbars, which would leave no gutter beside a dialog.
test.use({
    viewport: { width: 1280, height: 800 },
    launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] },
});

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

test("the scrollbar's gutter is dimmed with the page beside a dialog and a sheet over it", async ({ page }) => {
    const composer = await withMedia(page, "gutter");

    const dimmed = await expectEvenGutter(page);

    await composer.getByRole("button", { name: "Image 1, no description" }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    const editor = page.getByRole("dialog", { name: "Edit image 1" });
    await expect(editor).toBeVisible();
    // The composer's own backdrop has blurred the page already.
    expect(
        await editor.evaluate((element) => getComputedStyle(element, "::backdrop").backdropFilter),
    )
        .toBe("none");

    const dimmer = await expectEvenGutter(page);

    expect(dimmer[0]).toBeLessThan(dimmed[0]);
});

test("the scrollbar's gutter is dimmed with the page beside a sheet alone", async ({ page }) => {
    await logInLister(page);
    await page.goto("/lists");
    await page.getByRole("button", { name: "New list" }).click();
    await expect(page.getByRole("dialog", { name: "New list" })).toBeVisible();

    await expectEvenGutter(page);
});

test("less transparency dims the page more behind a dialog, without blurring it", async ({ page }) => {
    // `emulateMedia` doesn't have this feature. Dark sets its own dimming, which has to give way.
    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setEmulatedMedia", {
        features: [
            { name: "prefers-color-scheme", value: "dark" },
            { name: "prefers-reduced-transparency", value: "reduce" },
        ],
    });

    await logInLister(page);
    await page.goto("/lists");
    await page.getByRole("button", { name: "New list" }).click();
    const dialog = page.getByRole("dialog", { name: "New list" });
    await expect(dialog).toBeVisible();

    const backdrop = await dialog.evaluate((element) => {
        const style = getComputedStyle(element, "::backdrop");

        return { blur: style.backdropFilter, scrim: style.backgroundColor };
    });
    expect(backdrop.blur).toBe("blur(0px)");
    expect(backdrop.scrim).toMatch(/\/ 0\.75\)$/);
});
