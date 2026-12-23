import type { Locator, Page } from "@playwright/test";
import { expect, logIn, newUsername } from "./fixtures.ts";

/** Logs in as a new user on a desktop-sized window. */
export const start = async (page: Page, prefix: string): Promise<string> => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const username = newUsername(prefix);
    await logIn(page, username);

    return username;
};

/** Opens the composer from whichever "New post" button shows, and returns its dialog. */
export const openComposer = async (page: Page, name = "New post"): Promise<Locator> => {
    await page.getByRole("button", { name: "New post" }).filter({ visible: true }).first().click();
    const composer = page.getByRole("dialog", { name });
    await expect(composer).toBeVisible();

    return composer;
};
