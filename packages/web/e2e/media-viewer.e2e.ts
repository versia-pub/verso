import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { withMedia } from "./media-fixtures.ts";

/** Posts two pictures and returns the viewer, closed, and the tile that opens it. */
const post = async (page: Page, prefix: string) => {
    const composer = await withMedia(page, prefix);
    await composer.getByRole("textbox", { name: "Write a post" }).fill("Two pictures");
    const submit = composer.getByRole("button", { name: "Post", exact: true });
    await expect(submit).not.toHaveAttribute("aria-disabled", "true");
    await submit.click();
    await composer.getByRole("button", { name: "Post anyway" }).click();
    await expect(composer).toBeHidden();

    return {
        tile: page.locator("main").getByRole("button", { name: "Open image" }).first(),
        viewer: page.getByRole("dialog", { name: "Media" }),
    };
};

// A fade or a zoom is still running when `toBeVisible` passes.
const settled = (page: Page) =>
    page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));

const open = async (page: Page, tile: Locator, viewer: Locator) => {
    await tile.click();
    await expect(viewer).toBeVisible();
    await settled(page);
};

/** The frame of the slide the counter says is current. */
const currentFrame = async (viewer: Locator): Promise<Locator> => {
    const counter = await viewer.getByText(/^\d of \d$/).textContent();
    const index = Number(counter?.split(" ")[0]) - 1;

    return viewer.locator(`.media-viewer__slide[data-index="${index}"] .media-viewer__frame`);
};

const scaleOf = async (viewer: Locator): Promise<number> =>
    (await currentFrame(viewer)).evaluate((frame) => {
        const scale = getComputedStyle(frame).scale;

        return scale === "none" ? 1 : Number(scale);
    });

const translateOf = async (viewer: Locator): Promise<string> =>
    (await currentFrame(viewer)).evaluate((frame) => getComputedStyle(frame).translate);

const centreOf = async (locator: Locator): Promise<{ x: number; y: number }> => {
    const box = await locator.boundingBox();
    if (box === null) throw new Error("Not on screen");

    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

test("opens a post's pictures in a viewer that Escape, Back and a click beside the picture close", async ({ page }) => {
    const composer = await withMedia(page, "viewer");
    await composer.getByRole("textbox", { name: "Write a post" }).fill("Two pictures");
    const submit = composer.getByRole("button", { name: "Post", exact: true });
    await expect(submit).not.toHaveAttribute("aria-disabled", "true");
    await submit.click();
    await composer.getByRole("button", { name: "Post anyway" }).click();
    await expect(composer).toBeHidden();

    const tile = page.locator("main").getByRole("button", { name: "Open image" }).first();
    const viewer = page.getByRole("dialog", { name: "Media" });
    const counter = viewer.getByText(/^\d of \d$/);
    // A fade or a zoom is still running when `toBeVisible` passes.
    const settled = () =>
        page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
    const url = page.url();

    await tile.click();
    await expect(viewer).toBeVisible();
    await settled();
    await expect(viewer.getByRole("button", { name: "Close" })).toBeFocused();
    await expect(counter).toHaveText("1 of 2");

    await page.keyboard.press("ArrowRight");
    await expect(counter).toHaveText("2 of 2");

    await page.keyboard.press("Escape");
    await expect(viewer).toBeHidden();
    await settled();
    await expect(tile).toBeFocused();
    expect(page.url()).toBe(url);

    await tile.click();
    await expect(viewer).toBeVisible();
    await settled();
    await page.goBack();

    await expect(viewer).toBeHidden();
    await settled();
    expect(page.url()).toBe(url);
    await expect(tile).toBeVisible();

    await tile.click();
    await expect(viewer).toBeVisible();
    await settled();
    await viewer.locator(".media-viewer__frame").first().click();
    await expect(viewer).toBeVisible();
    const box = await viewer.boundingBox();
    if (box === null) throw new Error("No viewer");

    await page.mouse.click(box.x + box.width / 2, box.y + box.height - 8);

    await expect(viewer).toBeHidden();
    await settled();
    expect(page.url()).toBe(url);
});

test.describe("on a touch screen", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    type Point = { x: number; y: number };

    const touches = async (page: Page) => {
        const cdp = await page.context().newCDPSession(page);
        const send = (type: "touchStart" | "touchMove" | "touchEnd", points: Point[]) =>
            cdp.send("Input.dispatchTouchEvent", {
                type,
                touchPoints: points.map(({ x, y }, id) => ({ x, y, id })),
            });

        return {
            /** Moves each finger from its first point to its last in `steps` steps, `wait` ms apart. */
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

    const openOnPhone = async (page: Page, prefix: string) => {
        const { tile, viewer } = await post(page, prefix);
        await page.setViewportSize({ width: 390, height: 844 });
        await open(page, tile, viewer);

        return { tile, viewer };
    };

    test("pinches a picture bigger and pans it with one finger without swiping away", async ({ page }) => {
        const { viewer } = await openOnPhone(page, "pinch");
        const { drag } = await touches(page);
        const { x, y } = await centreOf(await currentFrame(viewer));

        await drag(
            [[{ x: x - 20, y }, { x: x - 90, y }], [{ x: x + 20, y }, { x: x + 90, y }]],
            10,
            16,
        );
        await settled(page);

        expect(await scaleOf(viewer)).toBeGreaterThan(1);
        await expect(viewer.getByRole("button", { name: "Zoom out" })).not.toHaveAttribute(
            "aria-disabled",
            "true",
        );

        const before = await translateOf(viewer);
        await drag([[{ x, y }, { x: x - 60, y: y + 10 }]], 6, 16);
        await settled(page);

        expect(await translateOf(viewer)).not.toBe(before);
        await expect(viewer.getByText(/^\d of \d$/)).toHaveText("1 of 2");
    });

    test("zooms in on a double-tap and out on another", async ({ page }) => {
        const { viewer } = await openOnPhone(page, "tap");
        const { x, y } = await centreOf(await currentFrame(viewer));

        await page.touchscreen.tap(x, y);
        await page.touchscreen.tap(x, y);
        await settled(page);
        expect(await scaleOf(viewer)).toBeCloseTo(2.5);

        await page.touchscreen.tap(x, y);
        await page.touchscreen.tap(x, y);
        await settled(page);
        expect(await scaleOf(viewer)).toBe(1);
    });

    test("a tap, a quick drag and another tap are not a double-tap", async ({ page }) => {
        const { viewer } = await openOnPhone(page, "flick");
        const { drag } = await touches(page);
        const { x, y } = await centreOf(await currentFrame(viewer));

        await page.touchscreen.tap(x, y);
        await drag([[{ x, y }, { x: x + 40, y }]], 2, 0);
        await page.touchscreen.tap(x, y);
        await settled(page);

        expect(await scaleOf(viewer)).toBe(1);
    });

    test("a long drag up or down closes the viewer and a short slow one springs back", async ({ page }) => {
        const { tile, viewer } = await openOnPhone(page, "dismiss");
        const { drag } = await touches(page);
        const { x, y } = await centreOf(await currentFrame(viewer));
        const url = page.url();

        await drag([[{ x, y }, { x, y: y + 40 }]], 8, 40);
        await settled(page);
        await expect(viewer).toBeVisible();
        expect(await translateOf(viewer)).toBe("none");

        await drag([[{ x, y }, { x, y: y + 844 * 0.4 }]], 8, 16);
        await expect(viewer).toBeHidden();
        await settled(page);
        expect(page.url()).toBe(url);

        await open(page, tile, viewer);
        const again = await centreOf(await currentFrame(viewer));
        await drag([[again, { x: again.x, y: again.y - 844 * 0.4 }]], 8, 16);
        await expect(viewer).toBeHidden();
        await settled(page);
        expect(page.url()).toBe(url);
    });
});

test("zooms with the buttons and keys, and a double-click, and resets on the next picture", async ({ page }) => {
    const { tile, viewer } = await post(page, "zoom");
    const zoomIn = viewer.getByRole("button", { name: "Zoom in" });
    const zoomOut = viewer.getByRole("button", { name: "Zoom out" });

    await open(page, tile, viewer);
    await expect(zoomOut).toHaveAttribute("aria-disabled", "true");

    await zoomIn.click();
    await zoomIn.click();
    await settled(page);
    expect(await scaleOf(viewer)).toBe(4);
    await expect(zoomIn).toHaveAttribute("aria-disabled", "true");

    await page.keyboard.press("-");
    await settled(page);
    expect(await scaleOf(viewer)).toBe(2);

    await page.keyboard.press("0");
    await settled(page);
    expect(await scaleOf(viewer)).toBe(1);
    await expect(zoomOut).toHaveAttribute("aria-disabled", "true");

    await (await currentFrame(viewer)).dblclick();
    await settled(page);
    expect(await scaleOf(viewer)).toBeCloseTo(2.5);

    await page.keyboard.press("ArrowRight");
    await expect(viewer.getByText(/^\d of \d$/)).toHaveText("2 of 2");
    await settled(page);
    expect(await scaleOf(viewer)).toBe(1);
});

test("a mouse press released over the bar does not lose the next pan", async ({ page }) => {
    const { tile, viewer } = await post(page, "capture");
    await open(page, tile, viewer);
    const frame = await currentFrame(viewer);
    const from = await centreOf(frame);
    const bar = await centreOf(viewer.getByText(/^\d of \d$/));

    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(bar.x, bar.y, { steps: 5 });
    await page.mouse.up();

    await viewer.getByRole("button", { name: "Zoom in" }).click();
    await settled(page);

    const before = await translateOf(viewer);
    const at = await centreOf(await currentFrame(viewer));
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x - 60, at.y - 10, { steps: 5 });
    await page.mouse.up();
    await settled(page);

    expect(await translateOf(viewer)).not.toBe(before);
});

test("zooms with Ctrl and the wheel without zooming the page", async ({ page }) => {
    const { tile, viewer } = await post(page, "wheel");
    await open(page, tile, viewer);
    const at = await centreOf(await currentFrame(viewer));

    await page.mouse.move(at.x, at.y);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -200);
    await page.keyboard.up("Control");
    await settled(page);

    expect(await scaleOf(viewer)).toBeGreaterThan(1);
    expect(await page.evaluate(() => globalThis.visualViewport?.scale)).toBe(1);
});

test("the wheel pans a zoomed picture and does nothing to an unzoomed one", async ({ page }) => {
    const { tile, viewer } = await post(page, "wheelpan");
    await open(page, tile, viewer);
    const counter = viewer.getByText(/^\d of \d$/);
    const at = await centreOf(await currentFrame(viewer));
    await page.mouse.move(at.x, at.y);

    const unzoomed = await translateOf(viewer);
    await page.mouse.wheel(60, 40);
    await settled(page);

    expect(await translateOf(viewer)).toBe(unzoomed);
    await expect(counter).toHaveText("1 of 2");

    await viewer.getByRole("button", { name: "Zoom in" }).click();
    await settled(page);
    await page.mouse.move(at.x, at.y);
    const zoomed = await translateOf(viewer);
    await page.mouse.wheel(60, 40);
    await settled(page);

    expect(await translateOf(viewer)).not.toBe(zoomed);
});
