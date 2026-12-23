import type { Locator } from "@playwright/test";
import { expect, logIn, newUsername, test } from "./fixtures.ts";

test.use({
    viewport: { width: 1280, height: 900 },
    // The request the test aborts.
    ignoredConsoleErrors: [/net::ERR_FAILED/],
});

/** The box once fades and rises have ended. */
const boxOf = async (locator: Locator) => {
    await locator.page().evaluate(() =>
        Promise.allSettled(document.getAnimations().map((a) => a.finished))
    );
    const box = await locator.boundingBox();
    if (box === null) throw new Error("Not on screen");

    return box;
};

test("an error toast over the composer shows once, clear of the footer, and outlasts it", async ({ page }) => {
    await logIn(page, newUsername("toast"));
    await page.route("**/api/v1/instance/languages", (route) => route.abort());
    await page.getByRole("button", { name: "New post" }).filter({ visible: true }).first().click();
    const composer = page.getByRole("dialog", { name: "New post" });
    const toasts = page.locator(".toasts__item").filter({ visible: true });

    await composer.getByRole("button", { name: "More options" }).click();

    await expect(toasts).toHaveText("Couldn't load the languages.");
    await expect(toasts.locator(".toasts__icon")).toBeVisible();

    await page.keyboard.press("Escape");
    const toast = await boxOf(composer.locator(".toasts__item"));
    const footer = await boxOf(composer.locator(".composer-dialog__footer"));

    expect(toast.y + toast.height).toBeLessThanOrEqual(footer.y);

    await composer.getByRole("button", { name: "Close" }).click();
    await expect(composer).toBeHidden();

    await expect(toasts).toHaveText("Couldn't load the languages.");
    await page.getByRole("button", { name: "Dismiss" }).click();
    await expect(page.locator(".toasts__item")).toHaveCount(0);
});
