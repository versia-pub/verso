import type { Locator, Page } from "@playwright/test";
import { expect, logIn, newUsername, post, test, tokenOf } from "./fixtures.ts";
import { red, settled } from "./media-fixtures.ts";
import { touches } from "./touch.ts";

const viewport = { width: 390, height: 844 };
// A phone's scrollbars overlay the page, so they take no width from the sheet.
test.use({ viewport, hasTouch: true, isMobile: true });

const boxOf = async (locator: Locator) => {
    await expect(locator).toBeVisible();
    await settled(locator.page());
    const box = await locator.boundingBox();
    if (box === null) throw new Error("Not on screen");

    return box;
};

/** The top bar's menu, the button that opens it and the sheet it is on a phone. */
const avatarMenu = (page: Page) => {
    const menu = page.getByRole("menu", { name: "Menu" });

    return {
        button: page.getByRole("banner").getByRole("button", { name: "Menu" }),
        menu,
        sheet: menu.locator(".popover-menu__sheet"),
        body: menu.locator(".popover-menu__body"),
    };
};

const openMenu = async (page: Page) => {
    const parts = avatarMenu(page);
    await parts.button.tap();
    await expect(parts.menu.getByRole("menuitem").first()).toBeFocused();
    await settled(page);

    return parts;
};

/** Moves one finger from the middle of `from`'s top edge, `down` px below it, by `by` px. */
const swipe = async (
    page: Page,
    from: Locator,
    { down = 10, by, steps = 8, wait = 16 }: {
        down?: number;
        by: number;
        steps?: number;
        wait?: number;
    },
) => {
    const box = await boxOf(from);
    const start = { x: box.x + box.width / 2, y: box.y + down };
    const { drag } = await touches(page);

    await drag([[start, { x: start.x, y: start.y + by }]], steps, wait);
};

/** Whether neither the sheet nor its scrim has a drag's styles left on it. */
const expectAtRest = async (menu: Locator, sheet: Locator) => {
    expect(await sheet.getAttribute("style") ?? "").toBe("");
    expect(await menu.getAttribute("style")).not.toMatch(/transition|--sheet-shade/);
};

const scrollTop = (locator: Locator) => locator.evaluate((element) => element.scrollTop);

const openPicker = async (page: Page) => {
    await page.getByRole("button", { name: "New post" }).filter({ visible: true }).first().tap();
    const composer = page.getByRole("dialog", { name: "New post" });
    await composer.getByRole("button", { name: "Emoji" }).tap();
    const picker = page.getByRole("dialog", { name: "Emoji" });
    await expect(picker.getByRole("gridcell").first()).toBeVisible();
    await settled(page);

    return { composer, picker };
};

test.beforeEach(async ({ page }) => {
    await logIn(page, newUsername("sheet"));
});

test("the avatar menu fills the width and touches the bottom edge, with its first item focused", async ({ page }) => {
    const { sheet } = await openMenu(page);

    const box = await boxOf(sheet);

    expect(box.x).toBe(0);
    expect(box.width).toBe(viewport.width);
    expect(box.y + box.height).toBeCloseTo(viewport.height, 0);
});

test("a long drag down closes the menu and focus returns to its button", async ({ page }) => {
    const { button, menu, sheet } = await openMenu(page);
    const { height } = await boxOf(sheet);

    await swipe(page, sheet, { by: height * 0.6, wait: 50 });

    await expect(menu).toBeHidden();
    await expect(button).toBeFocused();

    await openMenu(page);
    await expectAtRest(menu, sheet);
});

/** Returns the properties `locator`'s element has started to transition since this call. */
const transitionsOf = async (locator: Locator) => {
    const properties = await locator.evaluateHandle((element) => {
        const seen: string[] = [];
        element.addEventListener("transitionrun", (event) => {
            if (event.target === element) seen.push((event as TransitionEvent).propertyName);
        });

        return seen;
    });

    return () => properties.jsonValue();
};

// An animated sheet keeps its computed style when hidden, which would skip `@starting-style`.
test("the menu slides in again after a drag closed it", async ({ page }) => {
    const { menu, sheet } = await openMenu(page);
    const { height } = await boxOf(sheet);
    const transitions = await transitionsOf(sheet);

    await swipe(page, sheet, { by: height * 0.6, wait: 50 });
    await expect(menu).toBeHidden();
    await openMenu(page);

    expect(await transitions()).toContain("translate");
});

test("the menu's scrim stays in place while its sheet slides out", async ({ page }) => {
    const { menu } = await openMenu(page);

    const leaving = await menu.evaluate((element: HTMLElement) => {
        element.hidePopover();

        return getComputedStyle(element).translate;
    });

    expect(leaving).toBe("none");
});

test("the emoji picker keeps its layout while it slides out", async ({ page }) => {
    const { picker } = await openPicker(page);

    const leaving = await picker.evaluate((element: HTMLElement) => {
        element.hidePopover();
        const { display, flexDirection } = getComputedStyle(element);

        return { display, flexDirection };
    });

    expect(leaving).toEqual({ display: "flex", flexDirection: "column" });
});

test("a quick flick down closes the menu", async ({ page }) => {
    const { menu, sheet } = await openMenu(page);
    // Short of a quarter of it, so only the speed can close it.
    expect((await boxOf(sheet)).height / 4).toBeGreaterThan(60);

    await swipe(page, sheet, { by: 60, steps: 3, wait: 0 });

    await expect(menu).toBeHidden();
});

test("a short slow drag leaves the menu open, back in its place", async ({ page }) => {
    const { menu, sheet } = await openMenu(page);
    const before = await boxOf(sheet);

    await swipe(page, sheet, { by: 40, wait: 50 });

    await expect(menu).toBeVisible();
    expect((await boxOf(sheet)).y).toBe(before.y);
    await expectAtRest(menu, sheet);
});

test("a drag that starts on an item doesn't pick the item", async ({ page }) => {
    const { menu } = await openMenu(page);
    const url = page.url();

    await swipe(page, menu.getByRole("menuitem", { name: "Settings" }), { by: 30, wait: 50 });
    await settled(page);

    await expect(menu).toBeVisible();
    expect(page.url()).toBe(url);
});

test("Escape in the middle of a drag closes the menu, which opens again in its place", async ({ page }) => {
    const { menu, sheet } = await openMenu(page);
    const box = await boxOf(sheet);
    const x = box.x + box.width / 2;
    const { send } = await touches(page);

    await send("touchStart", [{ x, y: box.y + 10 }]);
    await send("touchMove", [{ x, y: box.y + 70 }]);
    await expect(sheet).toHaveAttribute("style", /translate/);
    await page.keyboard.press("Escape");
    await send("touchEnd", []);
    await expect(menu).toBeHidden();
    await openMenu(page);

    expect((await boxOf(sheet)).y).toBe(box.y);
    await expectAtRest(menu, sheet);
});

test("a touch while the sheet slides out doesn't stop it closing", async ({ page }) => {
    const { menu, sheet } = await openMenu(page);
    const box = await boxOf(sheet);
    const x = box.x + box.width / 2;
    const { send, drag } = await touches(page);

    await drag([[{ x, y: box.y + 10 }, { x, y: box.y + 10 + box.height * 0.5 }]], 5, 16);
    await send("touchStart", [{ x, y: viewport.height - 10 }]);
    await send("touchMove", [{ x, y: viewport.height - 40 }]);
    await send("touchEnd", []);

    await expect(menu).toBeHidden();
    await openMenu(page);
    expect((await boxOf(sheet)).y).toBe(box.y);
    await expectAtRest(menu, sheet);
});

test("the sheet goes back when the element under the finger is removed", async ({ page }) => {
    const { menu, sheet } = await openMenu(page);
    const item = menu.getByRole("menuitem", { name: "Settings" });
    const { x, y } = await boxOf(item);
    const { send } = await touches(page);

    await send("touchStart", [{ x: x + 20, y: y + 20 }]);
    await send("touchMove", [{ x: x + 20, y: y + 60 }]);
    await expect(sheet).toHaveAttribute("style", /translate/);
    await item.evaluate((element) => element.remove());
    await send("touchEnd", []);

    await expect.poll(() => sheet.getAttribute("style")).toBe("");
    await expectAtRest(menu, sheet);
});

test("a second finger ends the drag and puts the sheet back", async ({ page }) => {
    const { menu, sheet } = await openMenu(page);
    const box = await boxOf(sheet);
    const first = { x: box.x + 100, y: box.y + 10 };
    const { send } = await touches(page);

    await send("touchStart", [first]);
    await send("touchMove", [{ x: first.x, y: first.y + 60 }]);
    await expect(sheet).toHaveAttribute("style", /translate/);
    await send("touchStart", [{ x: first.x, y: first.y + 60 }, { x: 250, y: first.y }]);

    await expectAtRest(menu, sheet);
    await send("touchEnd", []);
    await expect(menu).toBeVisible();
});

test("a tap on the scrim closes the menu without opening the post under it", async ({ page }) => {
    const text = `under the scrim ${newUsername("post")}`;
    await post(page, await tokenOf(page), text);
    await page.reload();
    const card = page.locator("main article").filter({ hasText: text });
    const { x, y } = await boxOf(card.getByText(text));
    // The browser gives a tap close above an action icon to the icon.
    const point = { x: x + 5, y: y + 2 };
    const url = page.url();
    const { menu, sheet } = await openMenu(page);
    expect((await boxOf(sheet)).y).toBeGreaterThan(point.y);

    await page.touchscreen.tap(point.x, point.y);

    await expect(menu).toBeHidden();
    await settled(page);
    expect(page.url()).toBe(url);

    // The same tap with the menu gone opens it, so the point was over the post.
    await page.touchscreen.tap(point.x, point.y);
    await expect(page).not.toHaveURL(url);
});

test("a quick second tap on the scrim doesn't reach the post under it", async ({ page }) => {
    const text = `tapped twice ${newUsername("post")}`;
    await post(page, await tokenOf(page), text);
    await page.reload();
    const { x, y } = await boxOf(page.locator("main article").getByText(text));
    const url = page.url();
    const { menu } = await openMenu(page);

    // Not one after the other, so the second comes while the scrim fades.
    await Promise.all([
        page.touchscreen.tap(x + 5, y + 5),
        page.touchscreen.tap(x + 5, y + 5),
    ]);

    await expect(menu).toBeHidden();
    await settled(page);
    expect(page.url()).toBe(url);
});

test("Tab past the end of the More menu closes it", async ({ page }) => {
    await page.getByRole("button", { name: "New post" }).filter({ visible: true }).first().tap();
    await page.getByRole("button", { name: "More options" }).tap();
    const more = page.getByRole("dialog", { name: "More options" });
    await settled(page);
    await more.getByRole("checkbox", { name: "Write in Markdown" }).focus();
    await expect(more).toBeVisible();

    await page.keyboard.press("Tab");

    await expect(more).toBeHidden();
    await expect(page.locator(":focus")).toBeInViewport();
});

test("Escape in a composer menu closes the menu and keeps the composer", async ({ page }) => {
    await page.getByRole("button", { name: "New post" }).filter({ visible: true }).first().tap();
    const composer = page.getByRole("dialog", { name: "New post" });
    const visibility = composer.getByRole("button", { name: "Visibility: Public" });
    await visibility.tap();
    const menu = page.getByRole("menu", { name: "Visibility" });
    await expect(menu.getByRole("menuitemradio", { name: /^Public/ })).toBeFocused();

    await page.keyboard.press("Escape");

    await expect(menu).toBeHidden();
    await settled(page);
    await expect(composer).toBeVisible();
    await expect(visibility).toBeFocused();
});

test("the emoji picker shows emoji in a short window", async ({ page }) => {
    await page.setViewportSize({ width: 568, height: 320 });
    const { picker } = await openPicker(page);

    expect((await boxOf(picker.getByRole("grid", { name: "Emoji" }))).height).toBeGreaterThan(80);
});

test("a menu taller than a short window scrolls, and dragging down while scrolled scrolls back", async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: 260 });
    const { menu, sheet, body } = await openMenu(page);
    expect((await boxOf(sheet)).height).toBeLessThanOrEqual(260 - 32);

    await swipe(page, body, { down: 150, by: -120, wait: 30 });
    await expect.poll(() => scrollTop(body)).toBeGreaterThan(0);
    const scrolled = await scrollTop(body);

    await swipe(page, body, { down: 30, by: 120, wait: 30 });

    await expect.poll(() => scrollTop(body)).toBeLessThan(scrolled);
    await expect(menu).toBeVisible();
    await expectAtRest(menu, sheet);
});

test("a drag on the emoji picker's handle closes it and keeps the composer", async ({ page }) => {
    const { composer, picker } = await openPicker(page);
    const open = await boxOf(picker);
    expect(open.y + open.height).toBeCloseTo(viewport.height, 0);
    const transitions = await transitionsOf(picker);

    await swipe(page, picker.locator(".sheet-handle"), { by: 200 });

    await expect(picker).toBeHidden();
    await expect(composer).toBeVisible();

    await composer.getByRole("button", { name: "Emoji" }).tap();
    const box = await boxOf(picker);
    expect(box.y + box.height).toBeCloseTo(viewport.height, 0);
    expect(await picker.getAttribute("style")).not.toMatch(/translate|transition/);
    // It slides in at full opacity, as a sheet does.
    expect(await transitions()).toContain("translate");
    expect(await transitions()).not.toContain("opacity");
});

test("a short drag on the emoji picker's handle springs it back", async ({ page }) => {
    const { picker } = await openPicker(page);
    const before = await boxOf(picker);
    const transitions = await transitionsOf(picker);

    await swipe(page, picker.locator(".sheet-handle"), { by: 40, wait: 50 });

    await expect(picker).toBeVisible();
    expect((await boxOf(picker)).y).toBe(before.y);
    expect(await transitions()).toEqual(["translate"]);
    expect(await picker.getAttribute("style")).not.toMatch(/translate|transition/);
});

test("a downward swipe in a scrolled emoji grid scrolls it, and from its top closes the picker", async ({ page }) => {
    const { picker } = await openPicker(page);
    const grid = picker.getByRole("grid", { name: "Emoji" });
    await swipe(page, grid, { down: 180, by: -150, wait: 30 });
    await expect.poll(() => scrollTop(grid)).toBeGreaterThan(0);
    const scrolled = await scrollTop(grid);

    await swipe(page, grid, { down: 20, by: 100, wait: 30 });

    await expect.poll(() => scrollTop(grid)).toBeLessThan(scrolled);
    await expect(picker).toBeVisible();

    await grid.evaluate((element) => element.scrollTo(0, 0));
    await swipe(page, grid, { down: 20, by: 180 });

    await expect(picker).toBeHidden();
});

test("the skin tone menu stays a small menu beside its button", async ({ page }) => {
    const { picker } = await openPicker(page);

    await picker.getByRole("button", { name: /^Skin tone: / }).tap();
    const menu = page.getByRole("menu", { name: "Skin tone" });
    await expect(menu).toBeVisible();

    const box = await boxOf(menu);
    expect(box.width).toBeLessThan(viewport.width);
    expect(box.y + box.height).toBeLessThan(viewport.height);
    await expect(menu.locator(".sheet-handle")).toHaveCount(0);
});

test("a drag still closes the menu with reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const { button, menu, sheet } = await openMenu(page);
    const { height } = await boxOf(sheet);

    await swipe(page, sheet, { by: height * 0.6, wait: 50 });

    await expect(menu).toBeHidden();
    await expect(button).toBeFocused();
});

const openNewList = async (page: Page) => {
    await page.goto("/lists");
    const button = page.getByRole("button", { name: "New list" }).filter({ visible: true }).first();
    await button.tap();
    const dialog = page.getByRole("dialog", { name: "New list" });
    const name = dialog.getByRole("textbox", { name: "Name" });
    await expect(name).toBeFocused();
    await settled(page);

    return { button, dialog, name };
};

/** The composer with one picture, and the media editor over it. */
const openMediaEditor = async (page: Page) => {
    await page.getByRole("button", { name: "New post" }).filter({ visible: true }).first().tap();
    const composer = page.getByRole("dialog", { name: "New post" });
    await composer.locator('input[type="file"]').setInputFiles([red]);
    await composer.getByRole("button", { name: "Image 1, no description", exact: true }).tap();
    await page.getByRole("menuitem", { name: "Edit" }).tap();
    const editor = page.getByRole("dialog", { name: "Edit image 1" });
    await expect(editor.getByRole("textbox", { name: "Description" })).toBeFocused();
    await settled(page);

    return { composer, editor };
};

const expectDialogAtRest = async (dialog: Locator) => {
    expect(await dialog.getAttribute("style") ?? "").not.toMatch(/translate|transition|--sheet/);
};

const dimOf = (dialog: Locator) =>
    dialog.evaluate((element) => Number(getComputedStyle(element, "::backdrop").opacity));

test("a long drag down closes a dialog, which opens again in its place", async ({ page }) => {
    const { button, dialog } = await openNewList(page);
    const box = await boxOf(dialog);

    await swipe(page, dialog, { by: box.height * 0.6, wait: 50 });

    await expect(page.locator("dialog.list-dialog")).toHaveCount(0);
    await expect(button).toBeFocused();

    await button.tap();
    expect((await boxOf(dialog)).y).toBe(box.y);
    expect(await dimOf(dialog)).toBe(1);
    await expectDialogAtRest(dialog);
});

test("a short drag dims less while it lasts and springs a dialog back", async ({ page }) => {
    const { dialog } = await openNewList(page);
    const box = await boxOf(dialog);
    const x = box.x + box.width / 2;
    const { send } = await touches(page);

    await send("touchStart", [{ x, y: box.y + 10 }]);
    await send("touchMove", [{ x, y: box.y + 50 }]);
    await expect.poll(() => dimOf(dialog)).toBeCloseTo(1 - 40 / box.height, 2);
    // Held still, so that the release isn't a flick.
    await page.waitForTimeout(150);
    await send("touchEnd", []);

    await expect(dialog).toBeVisible();
    expect((await boxOf(dialog)).y).toBe(box.y);
    expect(await dimOf(dialog)).toBe(1);
    await expectDialogAtRest(dialog);
});

test("a long drag springs back a new list with a name typed", async ({ page }) => {
    const { dialog, name } = await openNewList(page);
    await name.fill("Print night");
    const box = await boxOf(dialog);

    await swipe(page, dialog, { by: box.height * 0.6, wait: 50 });
    await settled(page);

    await expect(dialog).toBeVisible();
    await expect(name).toHaveValue("Print night");
    expect((await boxOf(dialog)).y).toBe(box.y);
    await expectDialogAtRest(dialog);
});

test("a drag in the media editor's picture moves the ring and not the sheet", async ({ page }) => {
    const { editor } = await openMediaEditor(page);
    const picture = editor.locator(".focus-picker__picture");
    const ring = editor.getByRole("button", { name: "Focus point", exact: true });
    const box = await boxOf(editor);
    const { height } = await boxOf(picture);
    const before = await ring.getAttribute("style");

    // Past the distance that would close the editor.
    await swipe(page, picture, { by: Math.max(height, box.height / 3), wait: 50 });
    await settled(page);

    await expect(ring).not.toHaveAttribute("style", before ?? "");
    await expect(editor).toBeVisible();
    expect((await boxOf(editor)).y).toBe(box.y);
    await expectDialogAtRest(editor);
});

test("a drag in the media editor moves it and not the composer under it", async ({ page }) => {
    const { composer, editor } = await openMediaEditor(page);
    const box = await boxOf(editor);
    const x = box.x + box.width / 2;
    const { send } = await touches(page);

    await send("touchStart", [{ x, y: box.y + 10 }]);
    await send("touchMove", [{ x, y: box.y + 10 + box.height / 2 }]);

    await expect(editor).toHaveAttribute("style", /translate/);
    await expectDialogAtRest(composer);

    await send("touchEnd", []);
    await expect(editor).toBeHidden();
    await expect(composer).toBeVisible();
    await expectDialogAtRest(composer);
});

test.describe("on a wide window", () => {
    test.use({ viewport: { width: 1024, height: 800 }, hasTouch: false, isMobile: false });

    test("a click on a menu's padding leaves it open beside its button", async ({ page }) => {
        const menu = page.getByRole("menu", { name: "Account" });
        await page.locator('button[aria-haspopup="menu"]').filter({ visible: true }).first()
            .click();
        const box = await boxOf(menu);
        expect(box.width).toBeLessThan(400);

        await page.mouse.click(box.x + 4, box.y + box.height / 2);

        await settled(page);
        await expect(menu).toBeVisible();
    });
});
