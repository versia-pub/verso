import { expect, logIn, newUsername, test } from "./fixtures.ts";

for (
    const [screen, viewport] of [
        ["a phone", { width: 390, height: 800 }],
        ["a desktop", { width: 1280, height: 900 }],
    ] as const
) {
    test.describe(`on ${screen}`, () => {
        test.use({ viewport });

        test("More options opens on its panel, Tab reaches the date and Escape closes only it", async ({ page }) => {
            await logIn(page, newUsername("more"));
            await page.getByRole("button", { name: "New post" }).filter({ visible: true }).first()
                .click();
            const composer = page.getByRole("dialog", { name: "New post" });
            const button = composer.getByRole("button", { name: "More options" });
            const panel = page.getByRole("dialog", { name: "More options" });

            // By keyboard, where a focused panel would get the browser's ring.
            await button.press("Enter");

            await expect(panel).toBeFocused();
            await expect(panel).toHaveCSS("outline-style", "none");

            await page.keyboard.press("Tab");

            await expect(panel.getByLabel("Schedule for")).toBeFocused();
            await expect(panel).toBeVisible();

            await page.keyboard.press("Escape");

            await expect(panel).toBeHidden();
            await expect(composer).toBeVisible();
            await expect(button).toBeFocused();
        });
    });
}
