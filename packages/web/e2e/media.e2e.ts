import type { Locator, Page } from "@playwright/test";
import { expect, logIn, newUsername, test } from "./fixtures.ts";

const png = (base64: string, name: string) => ({
    name,
    mimeType: "image/png",
    buffer: Buffer.from(base64, "base64"),
});

const red = png(
    "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAMUlEQVR4nGM4oaFBU8QwasFoEI2motF8MFpUjJamo/XBaJU52qoYbReNNh01hkg+AAAaNmA9dI8oKQAAAABJRU5ErkJggg==",
    "red.png",
);
const blue = png(
    "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAMUlEQVR4nGPQ0DhBU8QwasFoEI2motF8MFpUjJamo/XBaJU52qoYbReNNh01hkg+AAAZ62A9hOlgiQAAAABJRU5ErkJggg==",
    "blue.png",
);

/** Opens a new post with `red` and `blue` attached, and returns the composer dialog. */
const withMedia = async (page: Page, prefix: string): Promise<Locator> => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await logIn(page, newUsername(prefix));
    await page.getByRole("button", { name: "New post" }).filter({ visible: true }).first().click();
    const composer = page.getByRole("dialog", { name: "New post" });
    await composer.locator('input[type="file"]').setInputFiles([red, blue]);
    await expect(composer.getByRole("button", { name: /^Image \d/ })).toHaveCount(2);

    return composer;
};

/** Opens the menu of the tile called `tile` and picks `item` from it. */
const pick = async (page: Page, composer: Locator, tile: string | RegExp, item: string) => {
    await composer.getByRole("button", { name: tile, exact: typeof tile === "string" }).click();
    await page.getByRole("menuitem", { name: item }).click();
};

test("opens a menu from a tile and describes, focuses, previews and removes the media", async ({ page }) => {
    const composer = await withMedia(page, "media");
    const tile = composer.getByRole("button", { name: "Image 2, no description" });

    await tile.click();
    const menu = page.getByRole("menu", { name: "Image 2" });
    await expect(menu.getByRole("menuitem", { name: "Add description" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(tile).toBeFocused();

    await pick(page, composer, "Image 2, no description", "Add description");
    const description = page.getByRole("dialog", { name: "Describe image 2" });
    await expect(description.getByRole("textbox", { name: "Description of image 2" }))
        .toBeFocused();
    await description.getByRole("textbox", { name: "Description of image 2" }).fill(
        "A blue square",
    );
    await description.getByRole("button", { name: "Done" }).click();
    await expect(description).toBeHidden();
    await expect(composer.getByRole("button", { name: "Image 2", exact: true })).toBeFocused();

    await pick(page, composer, "Image 2", "Set focus point");
    const focus = page.getByRole("dialog", { name: "Focus point of image 2" });
    await expect(focus.getByRole("button", { name: "Focus point" })).toBeFocused();
    const picture = focus.locator(".focus-picker");
    const box = await picture.boundingBox();
    if (box === null) throw new Error("No picture");

    await page.mouse.click(box.x + 5, box.y + 5);
    await expect(focus.getByRole("button", { name: "Focus point" })).toHaveAttribute(
        "style",
        /left: [0-3](\.\d+)?%; top: [0-3](\.\d+)?%/,
    );
    const center = focus.getByRole("button", { name: "Centre" });
    await expect(center).not.toHaveAttribute("aria-disabled", "true");
    await center.click();
    await expect(focus.getByRole("button", { name: "Focus point" })).toHaveAttribute(
        "style",
        /left: 50%; top: 50%/,
    );
    await expect(center).toHaveAttribute("aria-disabled", "true");
    await expect(center).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(focus).toBeHidden();
    await expect(composer.getByRole("button", { name: "Image 2", exact: true })).toBeFocused();

    await pick(page, composer, "Image 2", "Preview");
    const preview = page.getByRole("dialog", { name: "Image 2" });
    await expect(preview.getByRole("img", { name: "A blue square" })).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(preview).toBeHidden();

    await pick(page, composer, "Image 2", "Remove");
    await expect(composer.getByRole("button", { name: /^Image \d/ })).toHaveCount(1);
    await expect(composer.getByRole("button", { name: "Image 1, no description" })).toBeFocused();
});

test("moves a tile with Alt and the arrow keys", async ({ page }) => {
    const composer = await withMedia(page, "keys");
    await pick(page, composer, "Image 2, no description", "Add description");
    await page.getByRole("textbox", { name: /^Description of image/ }).fill("Blue");
    await page.keyboard.press("Escape");
    const tile = composer.getByRole("button", { name: "Image 2", exact: true });
    await expect(tile).toBeFocused();

    await page.keyboard.press("Alt+ArrowLeft");

    await expect(composer.getByRole("button", { name: "Image 1", exact: true })).toBeFocused();
    await expect(composer.getByRole("status").filter({ hasText: "Image 1 of 2" })).toBeAttached();
    // The description dialog closed itself on Escape, so its live region is gone, even while it fades.
    await expect(composer.locator("[role=status]", { hasText: "Image 1 of 2" })).toHaveCount(1);
    await page.keyboard.press("Alt+ArrowLeft");
    await expect(composer.getByRole("button", { name: "Image 1", exact: true })).toBeFocused();
});

test("hides media from the More menu and shows the row in the body only while it is on", async ({ page }) => {
    const composer = await withMedia(page, "sensitive");
    const more = page.getByRole("dialog", { name: "More options" });
    const row = composer.getByRole("checkbox", { name: "Hide media behind a warning" }).and(
        composer.locator(".media-list *"),
    );
    await expect(row).toBeHidden();

    await composer.getByRole("button", { name: "More options" }).click();
    await more.getByRole("checkbox", { name: "Hide media behind a warning" }).check();
    await page.keyboard.press("Escape");

    await expect(row).toBeVisible();
    // The row leaves with the click, so a check of the new state would find nothing.
    await row.click();
    await expect(row).toBeHidden();
});

test("drags a tile to a new place without opening its menu", async ({ page }) => {
    const composer = await withMedia(page, "drag");
    await pick(page, composer, "Image 2, no description", "Add description");
    await page.getByRole("textbox", { name: /^Description of image/ }).fill("Blue");
    await page.keyboard.press("Escape");
    const tiles = composer.locator(".media-list__item");
    const [first, last] = await Promise.all([
        tiles.nth(0).boundingBox(),
        tiles.nth(1).boundingBox(),
    ]);
    if (first === null || last === null) throw new Error("No tiles");

    await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
    await page.mouse.down();
    await page.mouse.move(first.x + first.width / 2 + 20, first.y + first.height / 2, { steps: 4 });
    await page.mouse.move(last.x + last.width / 2, last.y + last.height / 2, { steps: 8 });
    await page.mouse.up();

    await expect(composer.getByRole("button", { name: "Image 1", exact: true })).toBeVisible();
    await expect(composer.getByRole("button", { name: "Image 2, no description" })).toBeVisible();
    await expect(page.getByRole("menu")).toBeHidden();
});

test("dragging a tile past the grid's edge does not make the composer scroll", async ({ page }) => {
    const composer = await withMedia(page, "edge");
    const body = composer.locator(".composer-body");
    const tile = composer.locator(".media-list__item").first();
    const box = await tile.boundingBox();
    if (box === null) throw new Error("No tile");

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 400, box.y + 400, { steps: 8 });

    const scrolls = await body.evaluate((el) => ({
        x: el.scrollWidth > el.clientWidth,
        y: el.scrollHeight > el.clientHeight,
    }));
    await page.mouse.up();

    expect(scrolls).toEqual({ x: false, y: false });
});

test("letting go after Escape puts the tile back without opening its menu", async ({ page }) => {
    const composer = await withMedia(page, "esc");
    const tiles = composer.locator(".media-list__item");
    const [first, last] = await Promise.all([
        tiles.nth(0).boundingBox(),
        tiles.nth(1).boundingBox(),
    ]);
    if (first === null || last === null) throw new Error("No tiles");

    await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
    await page.mouse.down();
    await page.mouse.move(last.x + last.width / 2, last.y + last.height / 2, { steps: 8 });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    await page.mouse.up();

    await expect(composer).toBeVisible();
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(composer.getByRole("button", { name: "Image 1, no description" })).toBeVisible();
});

test("Tab closes the menu and moves on from the tile", async ({ page }) => {
    const composer = await withMedia(page, "tab");
    const first = composer.getByRole("button", { name: "Image 1, no description" });
    await first.click();
    const menu = page.getByRole("menu", { name: "Image 1" });
    await expect(menu.getByRole("menuitem", { name: "Add description" })).toBeFocused();

    await page.keyboard.press("Tab");

    await expect(menu).toBeHidden();
    await expect(composer.getByRole("button", { name: "Image 2, no description" })).toBeFocused();
});

test("clicking outside closes the menu, and the tile opens it again", async ({ page }) => {
    const composer = await withMedia(page, "dismiss");
    const tile = composer.getByRole("button", { name: "Image 1, no description" });
    const menu = page.getByRole("menu", { name: "Image 1" });
    await tile.click();
    await expect(menu).toBeVisible();

    await composer.getByRole("textbox", { name: "Write a post" }).click();
    await expect(menu).toBeHidden();
    await tile.click();

    await expect(menu).toBeVisible();
    await tile.click();
    await expect(menu).toBeHidden();
    await tile.click();
    await expect(menu).toBeVisible();
});

test("keeps a tile's menu inside a window too short for either side of it", async ({ page }) => {
    const composer = await withMedia(page, "short");
    await page.setViewportSize({ width: 1280, height: 500 });

    await composer.getByRole("button", { name: "Image 2, no description" }).click();
    const menu = page.getByRole("menu", { name: "Image 2" });
    await expect(menu).toBeVisible();
    const box = await menu.boundingBox();
    if (box === null) throw new Error("No menu");

    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(500);
});

test("reaches the tips and Centre in a window too short for the dialog", async ({ page }) => {
    const composer = await withMedia(page, "short");
    await page.setViewportSize({ width: 1280, height: 500 });

    await pick(page, composer, "Image 1, no description", "Add description");
    const description = page.getByRole("dialog", { name: "Describe image 1" });
    const last = description.getByText("A sentence or two is usually enough").filter({
        visible: true,
    });
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 1 });
    await expect(description.getByRole("button", { name: "Done" })).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(description).toBeHidden();

    await pick(page, composer, "Image 1, no description", "Set focus point");
    const focus = page.getByRole("dialog", { name: "Focus point of image 1" });
    await page.keyboard.press("ArrowRight");
    const centre = focus.getByRole("button", { name: "Centre" });
    await centre.click();
    await expect(focus.getByRole("button", { name: "Focus point" })).toHaveAttribute(
        "style",
        /left: 50%; top: 50%/,
    );
});

test("describes media in the sheet on a phone, with the tips folded away", async ({ page }) => {
    const composer = await withMedia(page, "phone");
    await page.setViewportSize({ width: 390, height: 800 });

    await pick(page, composer, "Image 1, no description", "Add description");
    const description = page.getByRole("dialog", { name: "Describe image 1" });
    const field = description.getByRole("textbox", { name: "Description of image 1" });
    await expect(field).toBeFocused();
    const tip = description.locator("details").getByText("Start with the most important thing.");
    await expect(tip).toBeHidden();

    await description.getByText("How to write a good description").click();

    await expect(tip).toBeVisible();
});

test("a press that starts in a media dialog and ends on its backdrop keeps it open, and one on the backdrop closes only it", async ({ page }) => {
    const composer = await withMedia(page, "backdrop");
    await pick(page, composer, "Image 1, no description", "Add description");
    const description = page.getByRole("dialog", { name: "Describe image 1" });
    const field = description.getByRole("textbox", { name: "Description of image 1" });
    await expect(field).toBeFocused();
    const inside = await field.boundingBox();
    if (inside === null) throw new Error("No field");

    await page.mouse.move(inside.x + 10, inside.y + 10);
    await page.mouse.down();
    await page.mouse.move(5, 5);
    await page.mouse.up();

    await expect(description).toHaveJSProperty("open", true);

    await page.mouse.click(5, 5);

    await expect(description).toBeHidden();
    await expect(composer).toHaveJSProperty("open", true);
});

test("a media dialog on a phone is a sheet on the bottom edge across the width", async ({ page }) => {
    const composer = await withMedia(page, "sheet");
    await page.setViewportSize({ width: 390, height: 844 });

    await pick(page, composer, "Image 1, no description", "Add description");
    const description = page.getByRole("dialog", { name: "Describe image 1" });

    await expect.poll(async () => {
        const box = await description.boundingBox();

        return box === null ? null : [box.x, box.y + box.height, box.width].map(Math.round);
    }).toEqual([0, 844, 390]);
});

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
