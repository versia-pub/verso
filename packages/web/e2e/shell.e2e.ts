import type { Locator, Page } from "@playwright/test";
import { expect, logIn, newUsername, post, test, tokenOf } from "./fixtures.ts";
import { expectSaved } from "./launch-fixtures.ts";
import { scrollY, tab } from "./refresh.ts";

/** Makes the page long enough to scroll. The element stays in `main` across navigations. */
const lengthen = (page: Page): Promise<void> =>
    page.getByRole("main").evaluate((main) => {
        const filler = document.createElement("div");
        filler.style.cssText = "flex: none; height: 3000px";
        main.append(filler);
    });

const scrollPage = (page: Page, top: number): Promise<void> =>
    page.evaluate((y) => globalThis.scrollTo({ top: y, behavior: "instant" }), top);

const opacity = (locator: Locator): Promise<string> =>
    locator.evaluate((element) => getComputedStyle(element).opacity);

/** Whether a tap in the middle of `locator` would reach it. */
const takesTap = (locator: Locator): Promise<boolean> =>
    locator.evaluate((element) => {
        const { x, y, width, height } = element.getBoundingClientRect();

        return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    });

/** Waits until the scroll events of the last scroll have been handled. */
const nextFrames = (page: Page): Promise<void> =>
    page.evaluate(() =>
        new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )
    );

test.beforeEach(async ({ page }) => {
    await logIn(page, newUsername("shell"));
});

test.describe("on a wide screen", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test("shows the side nav, main and aside side by side", async ({ page }) => {
        const nav = await page.getByRole("banner").getByRole("navigation", { name: "Main" })
            .boundingBox();
        const main = await page.getByRole("main").boundingBox();
        const aside = await page.getByRole("complementary").boundingBox();

        expect(nav).not.toBeNull();
        expect(main).not.toBeNull();
        expect(aside).not.toBeNull();
        expect(nav?.x).toBeLessThan(main?.x ?? 0);
        expect(main?.x).toBeLessThan(aside?.x ?? 0);
    });

    test("opens the side nav's account menu on its first item and closes it on Escape", async ({ page }) => {
        const button = page.locator("header.side-nav .account-menu__button");
        const menu = page.getByRole("menu", { name: "Account" });

        await button.click();

        await expect(button).toHaveAttribute("aria-expanded", "true");
        await expect(menu.getByRole("menuitem", { name: "Add account" })).toBeFocused();
        const row = await menu.getByRole("menuitem", { name: "Add account" }).boundingBox();
        const own = await button.boundingBox();
        expect(row?.x).toBeCloseTo(own?.x ?? 0, 0);
        expect(row?.width).toBeCloseTo(own?.width ?? 0, 0);

        await page.keyboard.press("ArrowDown");

        await expect(menu.getByRole("menuitem", { name: "Log out" })).toBeFocused();

        await page.keyboard.press("Escape");

        await expect(menu).toBeHidden();
        await expect(button).toBeFocused();
    });
});

test.describe("on a medium screen", () => {
    test.use({ viewport: { width: 1024, height: 800 } });

    test("shows the side nav and main side by side, without the aside", async ({ page }) => {
        const nav = await page.getByRole("banner").getByRole("navigation", { name: "Main" })
            .boundingBox();
        const main = await page.getByRole("main").boundingBox();

        expect(nav).not.toBeNull();
        expect(main).not.toBeNull();
        expect(nav?.x).toBeLessThan(main?.x ?? 0);
        await expect(page.getByRole("complementary")).toHaveCount(0);
    });
});

test.describe("on a phone", () => {
    test.use({ viewport: { width: 390, height: 800 } });

    test("shows the top bar, tab bar and New post button instead of the side nav", async ({ page }) => {
        // The side nav is the only banner with its own nav, so none visible means it is hidden.
        await expect(page.getByRole("banner").getByRole("navigation")).toHaveCount(0);
        await expect(page.getByRole("banner").getByRole("button", { name: "New post" }))
            .toHaveCount(
                0,
            );

        await expect(page.getByRole("banner").getByRole("button", { name: "Menu" })).toBeVisible();

        const tabs = page.getByRole("navigation", { name: "Main" });
        await expect(tabs).toHaveCount(1);
        await expect(tabs).toBeVisible();
        expect((await tabs.boundingBox())?.y).toBeGreaterThan(600);
        await expect(page.getByRole("main").getByRole("button", { name: "New post" }))
            .toBeVisible();
    });

    test("moves through the top bar's Menu and marks the current page", async ({ page }) => {
        const button = page.getByRole("banner").getByRole("button", { name: "Menu" });
        const menu = page.getByRole("menu", { name: "Menu" });

        await button.click();

        await expect(menu.getByRole("menuitem").first()).toBeFocused();

        await page.keyboard.press("End");

        await expect(menu.getByRole("menuitem", { name: "Log out" })).toBeFocused();

        await menu.getByRole("menuitem", { name: "Settings" }).click();

        await expect(page).toHaveURL(/\/settings$/);
        await expect(menu).toBeHidden();

        await button.click();

        await expect(menu.getByRole("menuitem", { name: "Settings" }))
            .toHaveAttribute("aria-current", "page");
    });

    test("keeps the bars clear of a notch and a home indicator", async ({ page, context }) => {
        const height = 800;
        const insets = { top: 59, bottom: 34 };
        const cdp = await context.newCDPSession(page);
        await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets });

        const menu = await page.getByRole("banner").getByRole("button", { name: "Menu" })
            .boundingBox();
        const tab = await page.getByRole("navigation", { name: "Main" })
            .getByRole("link", { name: "Home" }).boundingBox();

        expect(menu?.y).toBeGreaterThanOrEqual(insets.top);
        expect(tab === null ? undefined : tab.y + tab.height)
            .toBeLessThanOrEqual(height - insets.bottom);
    });

    test("hides the New post button on scrolling down, and brings it back on scrolling up", async ({ page }) => {
        const button = page.locator(".app-shell__fab");
        await lengthen(page);
        await expect.poll(() => takesTap(button)).toBe(true);

        await scrollPage(page, 600);

        await expect.poll(() => opacity(button)).toBe("0");
        // A tap goes through to what is under it.
        await expect.poll(() => takesTap(button)).toBe(false);

        await scrollPage(page, 500);

        await expect.poll(() => opacity(button)).toBe("1");
        await expect.poll(() => takesTap(button)).toBe(true);
    });

    test("shows the hidden New post button to the keyboard", async ({ page }) => {
        const button = page.locator(".app-shell__fab");
        await lengthen(page);
        await scrollPage(page, 600);
        await expect.poll(() => opacity(button)).toBe("0");

        // The button is just before the tab bar in the tab order.
        await tab(page, "Home").focus();
        await page.keyboard.press("Shift+Tab");

        await expect(button).toBeFocused();
        await expect.poll(() => opacity(button)).toBe("1");
        await expect.poll(() => takesTap(button)).toBe(true);
    });

    test("shows the New post button after a navigation from a scrolled page", async ({ page }) => {
        const button = page.locator(".app-shell__fab");
        await lengthen(page);
        await scrollPage(page, 600);
        await expect.poll(() => opacity(button)).toBe("0");

        await tab(page, "Explore").click();

        await expect(page).toHaveURL(/\/explore/);
        await expect.poll(() => opacity(button)).toBe("1");

        // The Home link puts the page back where it was, which isn't the viewer scrolling down.
        await tab(page, "Home").click();

        await expect.poll(() => scrollY(page)).toBeGreaterThan(200);
        await nextFrames(page);
        await expect(button).toHaveCSS("pointer-events", "auto");
        await expect.poll(() => opacity(button)).toBe("1");
    });

    test("shows the New post button after a reload of a scrolled page", async ({ page }) => {
        const token = await tokenOf(page);
        const lines = Array.from({ length: 12 }, (_, i) => `Line ${i}`).join("\n\n");
        for (let i = 0; i < 6; i++) await post(page, token, `Tall ${i}\n\n${lines}`);
        await page.goto("/");
        // The saved posts make the page tall as soon as it opens.
        await expectSaved(page, "Tall 0", "Tall 5");
        await scrollPage(page, 700);

        await page.reload();

        await expect.poll(() => scrollY(page)).toBeGreaterThan(200);
        await nextFrames(page);
        const button = page.locator(".app-shell__fab");
        await expect(button).toHaveCSS("pointer-events", "auto");
        await expect.poll(() => opacity(button)).toBe("1");
    });

    test("has no New post button on settings", async ({ page }) => {
        await page.getByRole("banner").getByRole("button", { name: "Menu" }).click();
        await page.getByRole("menuitem", { name: "Settings" }).click();

        await expect(page).toHaveURL(/\/settings$/);
        await expect(page.locator(".app-shell__fab")).toHaveCount(0);
        await expect(page.locator(".app-shell")).not.toHaveClass(/app-shell--fab/);
    });
});
