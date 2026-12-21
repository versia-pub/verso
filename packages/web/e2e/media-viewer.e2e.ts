import { expect, test } from "./fixtures.ts";
import { withMedia } from "./media-fixtures.ts";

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
