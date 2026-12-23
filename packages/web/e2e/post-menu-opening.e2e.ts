import type { Locator, Page } from "@playwright/test";
import { expect, logIn, newText, newUsername, post, test, tokenOf } from "./fixtures.ts";
import { red } from "./media-fixtures.ts";
import { items, opener, openMenu, postMenu, postWith } from "./post-menu-fixtures.ts";
import { member } from "./profile-fixtures.ts";

/** The box once popovers and fades have settled. */
const boxOf = async (locator: Locator) => {
    await expect(locator).toBeVisible();
    await locator.page().evaluate(() =>
        Promise.allSettled(document.getAnimations().map((a) => a.finished))
    );
    const box = await locator.boundingBox();
    if (box === null) throw new Error("Not on screen");

    return box;
};

test("right-clicking a post's text opens its menu at the pointer, and another right-click moves it", async ({ page }) => {
    // Room below the pointer, so the menu doesn't flip above it.
    await page.setViewportSize({ width: 1280, height: 1000 });
    const username = newUsername("point");
    await logIn(page, username);
    const token = await tokenOf(page);
    const lower = newText("lower");
    const upper = newText("upper");
    await post(page, token, lower);
    await post(page, token, upper);
    await page.goto(`/@${username}`);
    const menuOf = (text: string) => postWith(page, text).getByRole("dialog");
    // `dx` in from the left of the text. The menu opens down and right of it, so what is above or
    // left of the pointer stays clear for the next one.
    const rightClick = async (text: string, dx: number) => {
        const box = await boxOf(postWith(page, text).locator(".status-html"));
        const point = { x: Math.round(box.x + dx), y: Math.round(box.y + box.height / 2) };
        await page.mouse.move(point.x, point.y);
        await page.mouse.down({ button: "right" });
        await page.mouse.up({ button: "right" });

        return point;
    };
    const expectAt = async (menu: Locator, point: { x: number; y: number }) => {
        await expect.poll(async () => {
            const box = await boxOf(menu);

            return Math.max(Math.abs(box.x - point.x), Math.abs(box.y - point.y));
        }).toBeLessThanOrEqual(1);
    };

    await expectAt(menuOf(lower), await rightClick(lower, 40));
    await expectAt(menuOf(lower), await rightClick(lower, 10));
    await expectAt(menuOf(upper), await rightClick(upper, 10));
    await expect(menuOf(lower)).toBeHidden();
    await expect(page).toHaveURL(`/@${username}`);
});

test("right-clicking a link, an image, selected text or with Shift leaves the browser's own menu", async ({ page }) => {
    const username = newUsername("native");
    await logIn(page, username);
    const headers = { Authorization: `Bearer ${await tokenOf(page)}` };
    const media = await page.request.post("/api/v2/media", { headers, multipart: { file: red } });
    expect(media.ok(), await media.text()).toBe(true);
    const { id: mediaId } = await media.json();
    // It answers 206 until the media is processed.
    await expect.poll(async () =>
        (await page.request.get(`/api/v1/media/${mediaId}`, { headers })).status()
    ).toBe(200);
    const marker = newText("native");
    const created = await page.request.post("/api/v1/statuses", {
        headers,
        data: {
            status: `${marker} https://example.com/page`,
            media_ids: [mediaId],
        },
    });
    expect(created.ok(), await created.text()).toBe(true);
    await page.goto(`/@${username}`);
    const target = postWith(page, marker);
    const text = target.locator(".status-html");
    await expect(target.locator(".status-media")).toBeVisible();
    // It runs after the card's own listener, so it sees whether the card took the event.
    await page.evaluate(() =>
        addEventListener("contextmenu", (event) => {
            document.body.dataset.taken = String(event.defaultPrevented);
        })
    );
    const expectLeft = async (rightClick: () => Promise<void>) => {
        await page.evaluate(() => delete document.body.dataset.taken);
        await rightClick();
        await expect(page.locator("body")).toHaveAttribute("data-taken", "false");
        await expect(postMenu(page)).toBeHidden();
    };
    const onText = { button: "right", position: { x: 5, y: 8 } } as const;

    await expectLeft(() => text.getByRole("link").click({ button: "right" }));
    await expectLeft(() => target.locator(".status-media").click({ button: "right" }));
    await expectLeft(() => text.click({ ...onText, modifiers: ["Shift"] }));
    await text.evaluate((element) => getSelection()?.selectAllChildren(element));
    await expectLeft(() => text.click(onText));

    // The control: the same point opens it without a selection.
    await page.evaluate(() => getSelection()?.removeAllRanges());
    await text.click(onText);
    await expect(postMenu(page)).toBeVisible();
});

test("a click on the post or its neighbour only closes an open menu", async ({ page }) => {
    const username = newUsername("dismiss");
    await logIn(page, username);
    const token = await tokenOf(page);
    const below = newText("below");
    const above = newText("above");
    await post(page, token, below);
    await post(page, token, above);
    await page.goto("/");
    const neighbour = postWith(page, below).locator(".status-html");
    const historyLength = () => page.evaluate(() => history.length);
    await expect(neighbour).toBeVisible();
    const before = await historyLength();

    for (const clicked of [postWith(page, above).locator(".status-html"), neighbour]) {
        const menu = await openMenu(postWith(page, above));

        await clicked.click({ position: { x: 5, y: 8 } });

        await expect(menu).toBeHidden();
        await expect(page).toHaveURL("/");
    }

    // With no menu open a click opens the post, as the only entry added. The other post, since a
    // neighbour opened by mistake would be on its own page.
    await postWith(page, above).locator(".status-html").click({ position: { x: 5, y: 8 } });
    await expect(page).toHaveURL(new RegExp(`/@${username}/[^/]+$`));
    expect(await historyLength()).toBe(before + 1);
});

test.describe("on a phone", () => {
    // Mobile, for scrollbars that overlay the page and take no width.
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test("the menu is a bottom sheet with the items", async ({ page, browser }) => {
        const author = await member(browser, "author");
        const text = newText("phone");
        const { id } = await post(author.page, author.token, text);
        await logIn(page, newUsername("viewer"));
        await page.goto(`/@${author.username}/${id}`);

        const menu = await openMenu(postWith(page, text));

        const sheet = await boxOf(menu.locator(".popover-menu__sheet"));
        expect(sheet.x).toBe(0);
        expect(sheet.width).toBe(390);
        expect(sheet.y + sheet.height).toBeCloseTo(844, 0);
        await expect(items(menu)).toHaveCount(9);
        for (const entry of await items(menu).all()) {
            await expect(entry).toBeInViewport({ ratio: 0.99 });
        }
    });
});

/** Expects the open menu to lie inside the window, and a wheel over it to reach both its ends. */
const expectReachable = async (page: Page): Promise<void> => {
    const menu = postMenu(page);
    const size = page.viewportSize();
    if (size === null) throw new Error("No viewport");

    await expect(items(menu)).toHaveCount(9);
    const box = await boxOf(menu);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height);

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -2000);
    await expect(items(menu).first()).toBeInViewport({ ratio: 0.99 });
    await page.mouse.wheel(0, 2000);
    await expect(items(menu).last()).toBeInViewport({ ratio: 0.99 });
};

test("in a short window the whole menu is in view and scrolls, opened by the button or a right-click", async ({ page, browser }) => {
    const author = await member(browser, "author");
    const texts = Array.from({ length: 6 }, (_, i) => newText(`short ${i}`));
    for (const text of texts) await post(author.page, author.token, text);
    await logIn(page, newUsername("viewer"));
    await page.setViewportSize({ width: 1280, height: 400 });
    await page.goto(`/@${author.username}`);
    // The second and third from the top: rows far below the window are left empty.
    const target = postWith(page, texts[4]);
    await expect(target).toBeAttached();

    await opener(target).evaluate((element) => element.scrollIntoView({ block: "end" }));
    await openMenu(target);
    await expectReachable(page);

    await page.keyboard.press("Escape");
    await expect(postMenu(page)).toBeHidden();
    const text = postWith(page, texts[3]).locator(".status-html");
    await text.evaluate((element) => element.scrollIntoView({ block: "end" }));
    await text.click({ button: "right", position: { x: 10, y: 8 } });
    await expectReachable(page);
});
