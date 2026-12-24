import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openComposer, start } from "./composer-fixtures.ts";
import { blue, red, settled, withMedia } from "./media-fixtures.ts";

/** Opens the menu of the tile called `tile` and picks `item` from it. */
const pick = async (page: Page, composer: Locator, tile: string | RegExp, item: string) => {
    await composer.getByRole("button", { name: tile, exact: typeof tile === "string" }).click();
    await page.getByRole("menuitem", { name: item }).click();
};

test("opens a menu from a tile and edits, previews and removes the media", async ({ page }) => {
    const composer = await withMedia(page, "media");
    const tile = composer.getByRole("button", { name: "Image 2, no description" });

    await tile.click();
    const menu = page.getByRole("menu", { name: "Image 2" });
    await expect(menu.getByRole("menuitem", { name: "Edit" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(tile).toBeFocused();

    await pick(page, composer, "Image 2, no description", "Edit");
    const editor = page.getByRole("dialog", { name: "Edit image 2" });
    const field = editor.getByRole("textbox", { name: "Description" });
    await expect(field).toBeFocused();
    await field.fill("A blue square");
    await editor.getByRole("button", { name: "Done" }).click();
    await expect(editor).toBeHidden();
    await expect(composer.getByRole("button", { name: "Image 2", exact: true })).toBeFocused();

    await pick(page, composer, "Image 2", "Edit");
    const marker = editor.getByRole("button", { name: "Focus point", exact: true });
    await settled(page);
    const box = await editor.locator(".focus-picker__picture").boundingBox();
    if (box === null) throw new Error("No picture");

    // Just inside the dialog's round corner, which clips the picture.
    await page.mouse.click(box.x + 12, box.y + 12);
    await expect(marker).toHaveAttribute(
        "style",
        /-left: [0-3](\.\d+)?%; --focus-top: [0-3](\.\d+)?%/,
    );
    const reset = editor.getByRole("button", { name: "Reset focus point" });
    await reset.click();
    await expect(marker).toHaveAttribute("style", /-left: 50%; --focus-top: 50%/);
    await expect(reset).toHaveCount(0);
    await expect(marker).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(editor).toBeHidden();
    await expect(composer.getByRole("button", { name: "Image 2", exact: true })).toBeFocused();

    await pick(page, composer, "Image 2", "Preview");
    const viewer = page.getByRole("dialog", { name: "Media" });
    await expect(viewer.getByRole("region", { name: "Alt text" })).toHaveText("A blue square");
    await page.keyboard.press("Escape");
    await expect(viewer).toBeHidden();

    await pick(page, composer, "Image 2", "Remove");
    await expect(composer.getByRole("button", { name: /^Image \d/ })).toHaveCount(1);
    await expect(composer.getByRole("button", { name: "Image 1, no description" })).toBeFocused();
});

test("moves a tile with Alt and the arrow keys", async ({ page }) => {
    const composer = await withMedia(page, "keys");
    await pick(page, composer, "Image 2, no description", "Edit");
    await page.getByRole("textbox", { name: "Description" }).fill("Blue");
    await page.keyboard.press("Escape");
    const tile = composer.getByRole("button", { name: "Image 2", exact: true });
    await expect(tile).toBeFocused();

    await page.keyboard.press("Alt+ArrowLeft");

    await expect(composer.getByRole("button", { name: "Image 1", exact: true })).toBeFocused();
    await expect(composer.getByRole("status").filter({ hasText: "Image 1 of 2" })).toBeAttached();
    // The editor closed itself on Escape, so its live region is gone, even while it fades.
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
    await pick(page, composer, "Image 2, no description", "Edit");
    await page.getByRole("textbox", { name: "Description" }).fill("Blue");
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
    await expect(menu.getByRole("menuitem", { name: "Edit" })).toBeFocused();

    await page.keyboard.press("Tab");

    await expect(menu).toBeHidden();
    await expect(composer.getByRole("button", { name: "Remove image 1" })).toBeFocused();
});

test("a tile tints its picture under the pointer", async ({ page }) => {
    const composer = await withMedia(page, "tint");
    const tile = composer.getByRole("button", { name: "Image 1, no description" });
    const tint = () =>
        tile.evaluate((button) => getComputedStyle(button, "::after").backgroundColor);
    const plain = await tint();

    await tile.hover();

    await expect.poll(tint).not.toBe(plain);
});

test("a tile's X removes it and moves focus on", async ({ page }) => {
    const composer = await withMedia(page, "cross");
    const text = composer.getByRole("textbox", { name: "Write a post" });

    await composer.getByRole("button", { name: "Remove image 1" }).click();

    await expect(composer.getByRole("button", { name: /^Image \d/ })).toHaveCount(1);
    await expect(composer.getByRole("button", { name: "Image 1, no description" })).toBeFocused();
    await composer.getByRole("button", { name: "Remove image 1" }).click();
    await expect(composer.getByRole("button", { name: /^Image \d/ })).toHaveCount(0);
    await expect(text).toBeFocused();
});

test("a tile shows its file's size, also after a reload", async ({ page }) => {
    let composer = await withMedia(page, "size", [red]);
    const tile = composer.getByRole("button", { name: "Image 1, no description" });
    await expect(tile).toHaveAccessibleDescription("1 KB");
    await expect(composer.getByText("1 KB")).toBeVisible();
    await composer.getByRole("textbox", { name: "Write a post" }).fill("Kept");
    // Drafts are saved a moment after a change.
    await expect.poll(() =>
        page.evaluate(() =>
            Object.entries(localStorage).some(([key, value]) =>
                key.startsWith("verso.drafts.") && value.includes("Kept")
            )
        )
    ).toBe(true);

    await page.reload();
    composer = await openComposer(page);

    await expect(composer.getByRole("button", { name: "Image 1, no description" }))
        .toHaveAccessibleDescription("1 KB");
});

for (const markdown of [false, true]) {
    test(`media leaves the ${markdown ? "Markdown" : "rich"} text its height`, async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await start(page, "height");
        const composer = await openComposer(page);
        if (markdown) {
            await composer.getByRole("button", { name: "More options" }).click();
            await page.getByRole("checkbox", { name: "Write in Markdown" }).check();
        }
        const text = composer.getByRole("textbox", { name: "Write a post" });
        await settled(page);
        const before = (await text.boundingBox())?.height;
        expect(before).toBeGreaterThan(150);

        await composer.locator('input[type="file"]').setInputFiles([red, blue]);
        await expect(composer.getByRole("button", { name: /^Image \d/ })).toHaveCount(2);
        await settled(page);

        expect((await text.boundingBox())?.height).toBe(before);
    });
}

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

test("reaches Tips and Reset in a window too short for the dialog", async ({ page }) => {
    const composer = await withMedia(page, "short");
    await page.setViewportSize({ width: 1280, height: 500 });

    await pick(page, composer, "Image 1, no description", "Edit");
    const editor = page.getByRole("dialog", { name: "Edit image 1" });
    await editor.getByRole("button", { name: "Tips" }).click();
    const tips = editor.getByRole("group", { name: "Tips" });
    await expect(tips.getByRole("listitem").last()).toBeInViewport({ ratio: 1 });
    await expect(editor.getByRole("button", { name: "Done" })).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(tips).toBeHidden();

    await editor.getByRole("button", { name: "Focus point", exact: true }).press("ArrowRight");
    const reset = editor.getByRole("button", { name: "Reset focus point" });
    await reset.click();
    await expect(editor.getByRole("button", { name: "Focus point", exact: true }))
        .toHaveAttribute("style", /-left: 50%; --focus-top: 50%/);
});

test("describes media in the sheet on a phone, with the tips behind a button", async ({ page }) => {
    const composer = await withMedia(page, "phone");
    await page.setViewportSize({ width: 390, height: 800 });

    await pick(page, composer, "Image 1, no description", "Edit");
    const editor = page.getByRole("dialog", { name: "Edit image 1" });
    await expect(editor.getByRole("textbox", { name: "Description" })).toBeFocused();
    const tip = editor.getByText("Start with the most important thing.");
    await expect(tip).toBeHidden();

    await editor.getByRole("button", { name: "Tips" }).click();

    await expect(tip).toBeVisible();
});

test("a press that starts in a media dialog and ends on its backdrop keeps it open, and one on the backdrop closes only it", async ({ page }) => {
    const composer = await withMedia(page, "backdrop");
    await pick(page, composer, "Image 1, no description", "Edit");
    const editor = page.getByRole("dialog", { name: "Edit image 1" });
    const field = editor.getByRole("textbox", { name: "Description" });
    await expect(field).toBeFocused();
    const inside = await field.boundingBox();
    if (inside === null) throw new Error("No field");

    await page.mouse.move(inside.x + 10, inside.y + 10);
    await page.mouse.down();
    await page.mouse.move(5, 5);
    await page.mouse.up();

    await expect(editor).toHaveJSProperty("open", true);

    await page.mouse.click(5, 5);

    await expect(editor).toBeHidden();
    await expect(composer).toHaveJSProperty("open", true);
});

test("a media dialog on a phone is a sheet on the bottom edge across the width", async ({ page }) => {
    const composer = await withMedia(page, "sheet");
    await page.setViewportSize({ width: 390, height: 844 });

    await pick(page, composer, "Image 1, no description", "Edit");
    const editor = page.getByRole("dialog", { name: "Edit image 1" });

    await expect.poll(async () => {
        const box = await editor.boundingBox();

        return box === null ? null : [box.x, box.y + box.height, box.width].map(Math.round);
    }).toEqual([0, 844, 390]);
});

test("cancels a file the server is still processing, and keeps focus in the composer", async ({ page }) => {
    // Never answers that the files are processed.
    await page.route("**/api/v2/media", async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, json: { ...await response.json(), url: null } });
    });
    await page.route("**/api/v1/media/*", async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, json: { ...await response.json(), url: null } });
    });
    await start(page, "cancel");
    const composer = await openComposer(page);
    await composer.locator('input[type="file"]').setInputFiles([red, blue]);
    await expect(composer.getByText(/^Processing .*…$/)).toHaveCount(2);

    await composer.getByRole("button", { name: "Cancel upload of red.png" }).click();
    const other = composer.getByRole("button", { name: "Cancel upload of blue.png" });
    await expect(composer.getByText(/^Processing .*…$/)).toHaveText("Processing blue.png…");
    await expect(other).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(other).toBeHidden();
    await expect(composer.locator('[contenteditable="true"], textarea').first()).toBeFocused();
});
