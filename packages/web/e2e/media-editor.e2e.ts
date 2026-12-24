import type { Locator, Page } from "@playwright/test";
import { openComposer, start } from "./composer-fixtures.ts";
import { expect, newText, test, tokenOf } from "./fixtures.ts";
import { blue, red, settled, shaped, silence, uploadRed, withMedia } from "./media-fixtures.ts";
import { item, openMenu, postWith } from "./post-menu-fixtures.ts";

/** Opens the menu of the tile called `tile` in `composer` and picks `action` from it. */
const pick = async (page: Page, composer: Locator, tile: string, action: string) => {
    await composer.getByRole("button", { name: tile, exact: true }).click();
    await page.getByRole("menuitem", { name: action }).click();
};

/** Opens the editor of the first of two pictures and returns it with the composer. */
const edit = async (page: Page, prefix: string) => {
    const composer = await withMedia(page, prefix);
    await pick(page, composer, "Image 1, no description", "Edit");
    const editor = page.getByRole("dialog", { name: "Edit image 1" });
    await expect(editor.getByRole("textbox", { name: "Description" })).toBeFocused();

    return { composer, editor };
};

const ring = (editor: Locator): Locator =>
    editor.getByRole("button", { name: "Focus point", exact: true });

const boxOf = async (locator: Locator) => {
    const box = await locator.boundingBox();
    if (box === null) throw new Error("Not on screen");

    return box;
};

test("starts in the description, with the cursor at its end", async ({ page }) => {
    const { composer, editor } = await edit(page, "cursor");
    const field = editor.getByRole("textbox", { name: "Description" });
    await field.fill("A red square");
    await field.press("Home");
    await editor.getByRole("button", { name: "Done" }).click();
    await expect(editor).toBeHidden();

    await pick(page, composer, "Image 1", "Edit");

    await expect(field).toBeFocused();
    await expect(field).toHaveJSProperty("selectionStart", "A red square".length);
});

test("a drag moves the ring and both crops, and the hint leaves", async ({ page }) => {
    const { composer, editor } = await edit(page, "ringed");
    const hint = editor.getByText("Drag the ring to what matters");
    await expect(ring(editor)).toHaveAccessibleDescription(
        "Drag the ring to what matters or use the arrow keys",
    );
    await expect(hint).toHaveCSS("opacity", "1");
    await settled(page);
    const box = await boxOf(editor.locator(".focus-picker__picture"));

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 4, box.y + box.height * 0.75, { steps: 4 });
    await page.mouse.up();

    const moved = /-left: (24\.\d+|25(\.\d+)?)%; --focus-top: (74\.\d+|75(\.\d+)?)%/;
    await expect(ring(editor)).toHaveAttribute("style", moved);
    const crops = editor.locator(".crop-previews__image");
    await expect(crops).toHaveCount(2);
    for (const crop of await crops.all()) {
        await expect(crop).toHaveAttribute(
            "style",
            /object-position: (24\.\d+|25(\.\d+)?)% (74\.\d+|75(\.\d+)?)%/,
        );
    }
    await expect(hint).toHaveCSS("opacity", "0");

    await page.keyboard.press("Escape");
    await expect(editor).toBeHidden();
    await pick(page, composer, "Image 1, no description", "Edit");
    await expect(ring(editor)).toHaveAttribute("style", moved);
});

test("the ring stays whole in a corner, where the crops still go all the way", async ({ page }) => {
    const { editor } = await edit(page, "corner");
    await settled(page);
    const picture = await boxOf(editor.locator(".focus-picker__picture"));

    await page.mouse.move(picture.x + picture.width / 2, picture.y + picture.height / 2);
    await page.mouse.down();
    await page.mouse.move(picture.x - 20, picture.y - 20, { steps: 4 });
    await page.mouse.up();

    await expect(editor.locator(".crop-previews__image").first())
        .toHaveAttribute("style", /object-position: 0% 0%/);
    // The outline that focus draws reaches 8px past the ring.
    const marker = await boxOf(ring(editor));
    expect(marker.x - picture.x).toBeCloseTo(8, 0);
    expect(marker.y - picture.y).toBeCloseTo(8, 0);
});

test("the hint leaves a picture too short for it and the ring at 200% text", async ({ page }) => {
    const composer = await withMedia(page, "short", [red, shaped(160, 40, "wide.png")]);
    await page.setViewportSize({ width: 320, height: 700 });
    await page.addStyleTag({ content: ":root { font-size: 200%; }" });

    for (const [tile, opacity] of [["1", "1"], ["2", "0"]] as const) {
        await pick(page, composer, `Image ${tile}, no description`, "Edit");
        const editor = page.getByRole("dialog", { name: `Edit image ${tile}` });
        await expect(editor.locator(".focus-picker__image")).toBeVisible();
        await settled(page);

        await expect(editor.getByText("Drag the ring to what matters"))
            .toHaveCSS("opacity", opacity);
        await editor.getByRole("button", { name: "Done" }).click();
        await expect(editor).toBeHidden();
    }
});

test("Reset shows only off centre, centres the ring and focuses it", async ({ page }) => {
    const { editor } = await edit(page, "reset");
    const reset = editor.getByRole("button", { name: "Reset focus point" });
    const crops = editor.getByText("Crops");
    await expect(reset).toHaveCount(0);
    await settled(page);
    const before = await boxOf(crops);

    await ring(editor).press("ArrowLeft");
    await expect(reset).toBeVisible();
    expect(await boxOf(crops)).toEqual(before);
    await reset.click();

    await expect(ring(editor)).toHaveAttribute("style", /-left: 50%; --focus-top: 50%/);
    await expect(ring(editor)).toBeFocused();
    await expect(reset).toHaveCount(0);
});

test("the ring takes focus and arrow keys before the picture has loaded", async ({ page }) => {
    // Holds the pictures asked for after the upload, so its preview never arrives.
    // Earlier ones pass: other tests' posts have some, and `goto` waits for them.
    let uploaded = false;
    page.on("response", (response) => {
        uploaded ||= response.url().endsWith("/api/v2/media");
    });
    await page.route("**/*", async (route) => {
        if (!uploaded || route.request().resourceType() !== "image") await route.fallback();
    });
    const { editor } = await edit(page, "slow");
    await expect(editor.locator(".focus-picker__image")).toBeHidden();

    await ring(editor).focus();
    await expect(ring(editor)).toBeFocused();
    await page.keyboard.press("ArrowRight");

    await expect(ring(editor)).toHaveAttribute("style", /-left: 55%; --focus-top: 50%/);
});

test("Tips open below the field, and Escape closes only them", async ({ page }) => {
    const { editor } = await edit(page, "tips");
    const tips = editor.getByRole("group", { name: "Tips" });
    await expect(tips).toBeHidden();
    await settled(page);

    await editor.getByRole("button", { name: "Tips" }).click();

    await expect(tips.getByRole("listitem")).toHaveText([
        "Start with the most important thing.",
        "Copy any text in the image word for word.",
        "Skip “image of”. Screen readers say it.",
        "Mention colour or mood when it matters.",
    ]);
    await settled(page);
    const field = await boxOf(editor.getByRole("textbox", { name: "Description" }));
    expect((await boxOf(tips)).y).toBeGreaterThanOrEqual(field.y + field.height);
    await page.keyboard.press("Escape");
    await expect(tips).toBeHidden();
    await expect(editor).toHaveJSProperty("open", true);
});

test("the count shows only near the limit, and the hint says when it is reached", async ({ page }) => {
    const { editor } = await edit(page, "count");
    const instance = await (await page.request.get("/api/v2/instance")).json();
    const limit: number = instance.configuration.media_attachments.description_limit;
    const field = editor.getByRole("textbox", { name: "Description" });
    const count = editor.locator(".count-ring");

    await field.fill("a".repeat(Math.floor(limit / 2)));
    await expect(count).toHaveText("");
    await field.fill("a".repeat(limit - 10));

    await expect(count).toHaveText("10");

    await field.press("End");
    await field.pressSequentially("b".repeat(12));

    await expect(field).toHaveValue("a".repeat(limit - 10) + "b".repeat(10));
    await expect(field).toHaveAccessibleDescription(/^You've reached the .* character limit\.$/);
});

test("audio has a description and no picture or crops", async ({ page }) => {
    const composer = await withMedia(page, "audio", [silence]);
    await pick(page, composer, "Audio 1, no description", "Edit");

    const editor = page.getByRole("dialog", { name: "Edit audio 1" });
    const field = editor.getByRole("textbox", { name: "Description" });
    await expect(field).toBeFocused();
    await expect(field).toHaveAttribute("placeholder", "Rain on a tin roof");
    await expect(editor.locator(".focus-picker, .crop-previews, img")).toHaveCount(0);
    await settled(page);
    expect((await boxOf(editor)).width).toBe(544);
});

const windows = [
    { width: 320, height: 700 },
    { width: 390, height: 844 },
    { width: 1280, height: 500 },
    { width: 720, height: 900 },
];
const shapes = [
    { name: "square", file: red, ratio: 1 },
    { name: "tall", file: shaped(90, 160, "tall.png"), ratio: 9 / 16 },
    { name: "wide", file: shaped(160, 40, "wide.png"), ratio: 4 },
];

for (const { name, file, ratio } of shapes) {
    test(`the dialog fits the window around a ${name} picture`, async ({ page }) => {
        const composer = await withMedia(page, name, [file]);

        for (const size of windows) {
            await page.setViewportSize(size);
            await pick(page, composer, "Image 1, no description", "Edit");
            const editor = page.getByRole("dialog", { name: "Edit image 1" });
            const picture = editor.locator(".focus-picker__picture");
            await expect(editor.locator(".focus-picker__image")).toBeVisible();
            await settled(page);

            const box = await boxOf(editor);
            const at = `${size.width}x${size.height}`;
            expect(box.x, at).toBeGreaterThanOrEqual(0);
            expect(box.y, at).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width, at).toBeLessThanOrEqual(size.width);
            expect(box.y + box.height, at).toBeLessThanOrEqual(size.height);
            const sideways = await editor.evaluate((dialog) =>
                [dialog, ...dialog.querySelectorAll("*")]
                    .filter((el) =>
                        el.scrollWidth > el.clientWidth &&
                        ["auto", "scroll", "hidden"].includes(getComputedStyle(el).overflowX) &&
                        !el.matches(".visually-hidden")
                    )
                    .map((el) => el.className)
            );
            expect(sideways, at).toEqual([]);
            // The box the ring is placed in is the picture, not the pane around it.
            const shape = await boxOf(picture);
            expect(shape.width / shape.height, at).toBeCloseTo(ratio, 1);
            await expect(editor.getByRole("button", { name: "Done" }), at)
                .toBeInViewport({ ratio: 1 });

            await page.keyboard.press("Escape");
            await expect(editor).toBeHidden();
        }
    });
}

/** Checks that each way of closing the viewer closes only it and gives focus back to `tile`. */
const previews = async (page: Page, composer: Locator, tile: string, caption: string) => {
    const viewer = page.getByRole("dialog", { name: "Media" });
    const opener = composer.getByRole("button", { name: tile, exact: true });
    const ways = [
        () => page.keyboard.press("Escape"),
        () => page.goBack(),
        async () => {
            const box = await boxOf(viewer);
            await page.mouse.click(box.x + box.width / 2, box.y + box.height - 8);
        },
    ];

    for (const close of ways) {
        await pick(page, composer, tile, "Preview");
        await expect(viewer).toBeVisible();
        await settled(page);
        await expect(viewer.getByText("1 of 2")).toBeVisible();
        await expect(viewer.getByRole("region", { name: "Alt text" })).toHaveText(caption);

        await close();

        await expect(viewer).toBeHidden();
        await settled(page);
        await expect(composer).toHaveJSProperty("open", true);
        await expect(opener).toBeFocused();
    }
};

test("Preview opens the viewer over the composer, and closing it keeps the post", async ({ page }) => {
    const composer = await withMedia(page, "preview", [red, blue]);
    const text = composer.getByRole("textbox", { name: "Write a post" });
    await text.fill("Two squares");
    await pick(page, composer, "Image 1, no description", "Edit");
    const editor = page.getByRole("dialog", { name: "Edit image 1" });
    await editor.getByRole("textbox", { name: "Description" }).fill("The first square");
    await editor.getByRole("button", { name: "Done" }).click();
    await expect(editor).toBeHidden();

    await previews(page, composer, "Image 1", "The first square");

    await expect(text).toHaveText("Two squares");
});

test("Preview works the same while editing a published post", async ({ page }) => {
    await start(page, "published");
    const token = await tokenOf(page);
    const text = newText("published");
    const media = [
        await uploadRed(page, token, "The first square"),
        await uploadRed(page, token, "The second square"),
    ];
    const created = await page.request.post("/api/v1/statuses", {
        headers: { Authorization: `Bearer ${token}` },
        data: { status: text, media_ids: media },
    });
    expect(created.ok(), await created.text()).toBe(true);
    await page.reload();
    await item(await openMenu(postWith(page, text)), "Edit").click();
    const composer = page.getByRole("dialog", { name: "Edit post" });
    await expect(composer).toBeVisible();

    await previews(page, composer, "Image 1", "The first square");

    await expect(composer.getByRole("textbox", { name: "Write a post" })).toHaveText(text);
});

test("describing from the reminder opens the first media without a description", async ({ page }) => {
    await start(page, "reminded");
    const composer = await openComposer(page);
    await composer.locator('input[type="file"]').setInputFiles([red]);
    await composer.getByRole("textbox", { name: "Write a post" }).fill("One square");
    const submit = composer.getByRole("button", { name: "Post", exact: true });
    await expect(submit).not.toHaveAttribute("aria-disabled", "true");
    await submit.click();

    await composer.getByRole("button", { name: "Describe" }).click();

    await expect(
        page.getByRole("dialog", { name: "Edit image 1" })
            .getByRole("textbox", { name: "Description" }),
    ).toBeFocused();
});
