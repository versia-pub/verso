import type { Locator } from "@playwright/test";
import { expect, logIn, newText, newUsername, post, test, tokenOf } from "./fixtures.ts";

test.use({
    viewport: { width: 1280, height: 900 },
    // The requests the tests abort or refuse.
    ignoredConsoleErrors: [/net::ERR_FAILED|status of 500/],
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

test("an error toast over the composer shows once, and stays in its place as it closes", async ({ page }) => {
    await logIn(page, newUsername("toast"));
    await page.route("**/api/v1/instance/languages", (route) => route.fulfill({ status: 500 }));
    await page.getByRole("button", { name: "New post" }).filter({ visible: true }).first().click();
    const composer = page.getByRole("dialog", { name: "New post" });
    const toasts = page.locator(".toasts__item").filter({ visible: true });

    await composer.getByRole("button", { name: "More options" }).click();

    await expect(toasts).toHaveText("Couldn't load the languages. Retry");
    await expect(toasts.locator(".toasts__icon")).toBeVisible();

    await page.keyboard.press("Escape");
    const over = await boxOf(composer.locator(".toasts__item"));

    await composer.getByRole("button", { name: "Close" }).click();
    await expect(composer).toBeHidden();

    await expect(toasts).toHaveText("Couldn't load the languages. Retry");
    expect(await boxOf(toasts)).toEqual(over);
    await page.getByRole("button", { name: "Dismiss" }).click();
    await expect(page.locator(".toasts__item")).toHaveCount(0);
});

test("Retry by keyboard likes the post the server refused to, and gives focus back", async ({ page }) => {
    await logIn(page, newUsername("retry"));
    const text = newText("retry");
    await post(page, await tokenOf(page), text);
    await page.goto("/");
    const favourite = "**/api/v1/statuses/*/favourite";
    await page.route(favourite, (route) => route.fulfill({ status: 500 }));
    const like = page.getByRole("article").filter({ hasText: text })
        .getByRole("button", { name: /^Like/ });
    const toasts = page.locator(".toasts__item").filter({ visible: true });

    await like.click();
    await expect(toasts).toContainText("Couldn't like the post.");
    await page.unroute(favourite);
    await toasts.getByRole("button", { name: "Retry" }).press("Enter");

    await expect(like).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".toasts__item")).toHaveCount(0);
    await expect(like).toBeFocused();
});
