import type { Locator, Page } from "@playwright/test";
import { openComposer, start } from "./composer-fixtures.ts";
import { expect, test } from "./fixtures.ts";
import { red } from "./media-fixtures.ts";

const gripOf = (composer: Locator): Locator =>
    composer.getByRole("separator", { name: "Resize the text area" });

const boxOf = async (locator: Locator) => {
    const page = locator.page();
    // The dialog rises as it opens, which would move a box mid-measure.
    await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
    const rect = await locator.boundingBox();
    expect(rect).not.toBeNull();

    return rect ?? { x: 0, y: 0, width: 0, height: 0 };
};

const heightOf = async (locator: Locator): Promise<number> =>
    Math.round((await boxOf(locator)).height);

/** Drags the grip down by `dy`, or up when negative. */
const drag = async (page: Page, grip: Locator, dy: number): Promise<void> => {
    const { x, y, width, height } = await boxOf(grip);
    const [fromX, fromY] = [x + width / 2, y + height / 2];

    await page.mouse.move(fromX, fromY);
    await page.mouse.down();
    await page.mouse.move(fromX, fromY + dy, { steps: 8 });
    await page.mouse.up();
};

/** Waits until `aria-valuenow` matches the body's rendered height. */
const expectValue = async (grip: Locator, body: Locator): Promise<void> => {
    await expect.poll(async () =>
        Math.abs(Number(await grip.getAttribute("aria-valuenow")) - (await boxOf(body)).height)
    ).toBeLessThanOrEqual(1);
};

test("keeps the height the body is dragged to after a reload, with the editor filling it", async ({ page }) => {
    await start(page, "resize");
    let composer = await openComposer(page);
    const body = composer.locator(".composer-body");
    const editor = composer.getByRole("textbox", { name: "Write a post" });
    const dialogBefore = await heightOf(composer);
    const before = await heightOf(body);

    await drag(page, gripOf(composer), 150);

    await expect.poll(() => heightOf(body)).toBe(before + 150);
    expect(await heightOf(composer)).toBeGreaterThan(dialogBefore);
    const [bodyBox, editorBox] = [await boxOf(body), await boxOf(editor)];
    // The body's padding and nothing else is left under the editor.
    expect(Math.round(bodyBox.y + bodyBox.height - editorBox.y - editorBox.height))
        .toBeLessThanOrEqual(16);

    await page.reload();
    composer = await openComposer(page);

    await expect.poll(() => heightOf(composer.locator(".composer-body"))).toBe(before + 150);
});

test("stops a drag at what the window leaves the dialog, and at the body's minimum", async ({ page }) => {
    await start(page, "limits");
    const composer = await openComposer(page);
    const body = composer.locator(".composer-body");
    const grip = gripOf(composer);

    await drag(page, grip, 2000);

    await expectValue(grip, body);
    await expect(grip).toHaveAttribute(
        "aria-valuenow",
        await grip.getAttribute("aria-valuemax") ?? "",
    );
    const dialog = await boxOf(composer);
    expect(dialog.y + dialog.height).toBeLessThanOrEqual(900);
    await expect(composer.getByRole("button", { name: "Post", exact: true })).toBeInViewport({
        ratio: 1,
    });

    await drag(page, grip, -2000);

    await expect.poll(() => heightOf(body)).toBe(192);
    await expect(grip).toHaveAttribute("aria-valuemin", "192");
    await expectValue(grip, body);
});

test("resizes by keyboard, telling the body's height", async ({ page }) => {
    await start(page, "keys");
    const composer = await openComposer(page);
    const body = composer.locator(".composer-body");
    const grip = gripOf(composer);
    const before = await heightOf(body);
    await grip.focus();
    await expect(grip).toHaveAttribute("aria-controls", await body.getAttribute("id") ?? "");
    await expectValue(grip, body);

    await page.keyboard.press("ArrowDown");

    await expect.poll(() => heightOf(body)).toBe(before + 24);
    await expectValue(grip, body);

    await page.keyboard.press("ArrowUp");

    await expect.poll(() => heightOf(body)).toBe(before);
    await expectValue(grip, body);

    await page.keyboard.press("Home");

    await expect.poll(() => heightOf(body)).toBe(192);
    await expectValue(grip, body);

    await page.keyboard.press("End");

    await expectValue(grip, body);
    await expect(grip).toHaveAttribute(
        "aria-valuenow",
        await grip.getAttribute("aria-valuemax") ?? "",
    );
    const dialog = await boxOf(composer);
    expect(dialog.y + dialog.height).toBeLessThanOrEqual(900);

    await page.keyboard.press("Escape");

    await expect(composer).toBeHidden();
});

test("follows the window's height with its maximum", async ({ page }) => {
    await start(page, "window");
    const composer = await openComposer(page);
    const grip = gripOf(composer);
    await expect(grip).not.toHaveAttribute("aria-valuemax", "0");
    const before = Number(await grip.getAttribute("aria-valuemax"));

    await page.setViewportSize({ width: 1280, height: 1000 });

    await expect(grip).toHaveAttribute("aria-valuemax", String(before + 100));
});

test("keeps a saved height through a short window and the narrow layout", async ({ page }) => {
    await start(page, "keep");
    const composer = await openComposer(page);
    const body = composer.locator(".composer-body");
    const before = await heightOf(body);
    await drag(page, gripOf(composer), 250);
    await expect.poll(() => heightOf(body)).toBe(before + 250);

    await page.setViewportSize({ width: 1280, height: 500 });

    await expect.poll(() => heightOf(body)).toBeLessThan(before + 250);
    await expectValue(gripOf(composer), body);

    // Neither can grow it here, so neither may replace the saved height.
    await gripOf(composer).press("ArrowDown");
    await drag(page, gripOf(composer), 50);

    await page.setViewportSize({ width: 600, height: 900 });

    await expect(gripOf(composer)).toHaveCount(0);
    await expect(body).not.toHaveAttribute("style", /height/);

    await page.setViewportSize({ width: 1280, height: 900 });

    await expect.poll(() => heightOf(body)).toBe(before + 250);
});

test("media joins the text without shrinking or scrolling it, until the window is too short", async ({ page }) => {
    await start(page, "joined");
    const composer = await openComposer(page);
    const body = composer.locator(".composer-body");
    const text = composer.getByRole("textbox", { name: "Write a post" });
    const grip = gripOf(composer);
    const scrolls = () => body.evaluate((el) => el.scrollHeight > el.clientHeight);
    await drag(page, grip, 100);
    const before = await heightOf(text);
    const saved = await grip.getAttribute("aria-valuenow");

    await composer.locator('input[type="file"]').setInputFiles([red]);
    await expect(composer.getByRole("button", { name: /^Image 1/ })).toBeVisible();

    await expect.poll(() => heightOf(text)).toBe(before);
    expect(await scrolls()).toBe(false);
    await expect(grip).toHaveAttribute("aria-valuenow", saved ?? "");
    await grip.press("ArrowDown");
    await expect.poll(() => heightOf(text)).toBe(before + 24);

    await page.setViewportSize({ width: 1280, height: 500 });

    await expect.poll(() => heightOf(text)).toBeLessThan(before);
    expect(await scrolls()).toBe(false);
});

for (const markdown of [false, true]) {
    test(`holds a long text at the chosen height, above the media, in ${markdown ? "Markdown" : "rich text"}`, async ({ page }) => {
        await start(page, `long-${markdown}`);
        const composer = await openComposer(page);
        const body = composer.locator(".composer-body");
        const box = composer.locator(".composer-body__text");
        const grip = gripOf(composer);
        const scrolls = (locator: Locator) =>
            locator.evaluate((el) => el.scrollHeight > el.clientHeight);
        if (markdown) {
            await composer.getByRole("button", { name: "More options" }).click();
            await page.getByRole("checkbox", { name: "Write in Markdown" }).check();
        }
        await composer.getByRole("textbox", { name: "Write a post" }).focus();
        for (let i = 0; i < 40; i++) await page.keyboard.press("Enter");
        await page.keyboard.type("last");
        expect(await scrolls(body)).toBe(true);
        const full = await heightOf(body);

        await grip.focus();
        await expectValue(grip, body);
        await page.keyboard.press("ArrowUp");

        await expect.poll(() => heightOf(body)).toBe(full - 24);
        await expectValue(grip, body);

        await drag(page, grip, -200);

        await expect.poll(() => heightOf(body)).toBe(full - 224);
        await expectValue(grip, body);
        expect([await scrolls(body), await scrolls(box)]).toEqual([false, true]);

        await composer.locator('input[type="file"]').setInputFiles([red]);
        const image = composer.getByRole("button", { name: /^Image 1/ });

        await expect(image).toBeInViewport({ ratio: 1 });
        expect(await scrolls(body)).toBe(false);
        await expect(grip).toHaveAttribute("aria-valuenow", String(full - 224));

        await grip.press("Enter");

        await expect.poll(() => scrolls(body)).toBe(true);
        expect(await scrolls(box)).toBe(false);
    });
}

test("hides the format bubble once its text scrolls out of a chosen height", async ({ page }) => {
    await start(page, "bubble");
    const composer = await openComposer(page);
    await drag(page, gripOf(composer), 50);
    await composer.getByRole("textbox", { name: "Write a post" }).focus();
    await page.keyboard.type("first");
    for (let i = 0; i < 30; i++) await page.keyboard.press("Enter");
    await composer.locator('input[type="file"]').setInputFiles([red]);
    await expect(composer.getByRole("button", { name: /^Image 1/ })).toBeVisible();
    await page.keyboard.press("ControlOrMeta+Home");
    await page.keyboard.press("Shift+End");
    const bubble = page.locator(".format-bubble");
    await expect(bubble).toHaveCSS("opacity", "1");
    await expect(page.getByRole("toolbar", { name: "Format selection" })).toBeVisible();

    await composer.locator(".composer-body__text").evaluate((el) => el.scrollTo(0, 300));

    await expect(bubble).toHaveCSS("opacity", "0");
});

test("goes back to the automatic height on a double-click or Enter, even after a reload", async ({ page }) => {
    await start(page, "auto");
    let composer = await openComposer(page);
    let body = composer.locator(".composer-body");
    const before = await heightOf(body);
    await drag(page, gripOf(composer), 120);
    await expect.poll(() => heightOf(body)).toBe(before + 120);

    await gripOf(composer).dblclick();

    await expect.poll(() => heightOf(body)).toBe(before);

    await page.reload();
    composer = await openComposer(page);
    body = composer.locator(".composer-body");

    await expect.poll(() => heightOf(body)).toBe(before);

    await gripOf(composer).focus();
    await page.keyboard.press("ArrowDown");
    await expect.poll(() => heightOf(body)).toBe(before + 24);
    await page.keyboard.press("Enter");

    await expect.poll(() => heightOf(body)).toBe(before);

    await page.reload();
    composer = await openComposer(page);

    await expect.poll(() => heightOf(composer.locator(".composer-body"))).toBe(before);
});

test("leaves the automatic height alone on a press that only moves sideways", async ({ page }) => {
    await start(page, "click");
    const composer = await openComposer(page);
    const body = composer.locator(".composer-body");

    const { x, y } = await boxOf(gripOf(composer));
    await page.mouse.move(x + 8, y + 12);
    await page.mouse.down();
    await page.mouse.move(x + 16, y + 12, { steps: 4 });
    await page.mouse.up();

    await expect(body).not.toHaveAttribute("style", /height/);
    expect(await page.evaluate(() => localStorage.getItem("verso.composer-height"))).toBeNull();
});

test("keeps a drag that starts as the second press of a double-click", async ({ page }) => {
    await start(page, "second");
    const composer = await openComposer(page);
    const body = composer.locator(".composer-body");
    const before = await heightOf(body);
    const { x, y } = await boxOf(gripOf(composer));

    await page.mouse.click(x + 12, y + 12);
    await page.mouse.down({ clickCount: 2 });
    await page.mouse.move(x + 12, y + 92, { steps: 4 });
    await page.mouse.up({ clickCount: 2 });

    await expect.poll(() => heightOf(body)).toBe(before + 80);
    expect(await page.evaluate(() => localStorage.getItem("verso.composer-height"))).toBe(
        String(before + 80),
    );
});

test("resets on a double-click that strays a little", async ({ page }) => {
    await start(page, "stray");
    const composer = await openComposer(page);
    const body = composer.locator(".composer-body");
    const before = await heightOf(body);
    await drag(page, gripOf(composer), 100);
    const { x, y } = await boxOf(gripOf(composer));

    await page.mouse.click(x + 12, y + 12);
    await page.mouse.down({ clickCount: 2 });
    await page.mouse.move(x + 12, y + 14);
    await page.mouse.up({ clickCount: 2 });

    await expect.poll(() => heightOf(body)).toBe(before);
});

// Text under 16px narrows the dialog's side padding, which the grip sits in.
for (const textSize of ["100%", "75%"]) {
    test(`has a grip that covers neither the body nor the Post button at ${textSize} text`, async ({ page }) => {
        await start(page, "cover");
        const composer = await openComposer(page);
        await page.evaluate(
            (size) => void (document.documentElement.style.fontSize = size),
            textSize,
        );
        const grip = await boxOf(gripOf(composer));
        const body = await boxOf(composer.locator(".composer-body"));
        const post = await boxOf(composer.getByRole("button", { name: "Post", exact: true }));
        const dialog = await boxOf(composer);

        expect([grip.width, grip.height]).toEqual([24, 24]);
        expect(grip.y).toBeGreaterThanOrEqual(body.y + body.height - 0.5);
        expect(grip.x >= post.x + post.width - 0.5 || grip.y + grip.height <= post.y).toBe(true);
        expect(grip.x + grip.width).toBeLessThanOrEqual(dialog.x + dialog.width);
        // Nothing lies over it.
        expect(
            await gripOf(composer).evaluate((node) => {
                const { left, top, right, bottom } = node.getBoundingClientRect();

                return [[left + 1, top + 1], [right - 1, bottom - 1]].every(([x, y]) =>
                    document.elementFromPoint(x ?? 0, y ?? 0) === node
                );
            }),
        ).toBe(true);
    });
}
