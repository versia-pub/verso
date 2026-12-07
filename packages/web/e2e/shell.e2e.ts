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
});
