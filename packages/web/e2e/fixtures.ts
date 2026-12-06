import { expect, type Locator, type Page, test as base } from "@playwright/test";

/** Every test fails on a console error or an uncaught exception in the page. */
export const test = base.extend({
    page: async ({ page }, use) => {
        const problems: string[] = [];
        page.on("console", (message) => {
            if (message.type() === "error") problems.push(`console: ${message.text()}`);
        });
        page.on("pageerror", (error) => problems.push(`page error: ${error.message}`));

        await use(page);

        expect(problems).toEqual([]);
    },
});

export { expect };

/** A username no other test uses, for the dev login, which takes any. */
export const newUsername = (prefix: string): string =>
    `${prefix}_${crypto.randomUUID().slice(0, 8)}`;

/** The side nav's account menu button, named after the current account. */
export const accountMenu = (page: Page, username: string): Locator =>
    page.getByRole("banner").getByRole("button", { name: new RegExp(`@${username}\\b`) });

/**
 * Finishes a login that has started, on the issuer chooser or the dev login's form, and ends on the
 * web app, signed in.
 */
export const finishLogin = async (page: Page, username: string): Promise<void> => {
    const chooser = page.getByRole("button", { name: "Development login" });
    const field = page.getByRole("textbox");

    await chooser.or(field).waitFor();
    if (await chooser.isVisible()) await chooser.click();

    await field.fill(username);
    await page.getByRole("button", { name: "Log in" }).click();

    // The only signed-in control that shows at every width.
    await expect(page.getByRole("link", { name: "New post" })).toBeVisible();
};

/** Logs in as `username` from the web app's home page, with its Log in button. */
export const logIn = async (page: Page, username: string): Promise<void> => {
    await page.goto("/");
    await page.getByRole("main").getByRole("button", { name: "Log in" }).click();

    await finishLogin(page, username);
};
