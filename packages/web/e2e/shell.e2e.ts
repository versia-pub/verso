import { expect, logIn, newUsername, test } from "./fixtures.ts";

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
});
