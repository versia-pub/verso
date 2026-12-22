import { accountMenu, expect, finishLogin, logIn, newUsername, test } from "./fixtures.ts";
import type { Page } from "@playwright/test";

test.use({
    serviceWorkers: "allow",
    // What Chromium logs for each request the app makes without a connection.
    ignoredConsoleErrors: [/net::ERR_INTERNET_DISCONNECTED/],
});

/** The start of the view in a page the server renders, which the app's own page lacks. */
const serverView = '<main class="verso-view"';

const workerActive = async (page: Page): Promise<void> => {
    await expect.poll(() =>
        page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state)
    ).toBe("activated");
};

test("opens the app without a connection once logged in", async ({ page, context }) => {
    const username = newUsername("offline");
    await logIn(page, username);
    await workerActive(page);
    const home = page.getByRole("banner").getByRole("link", { name: "Home" });

    await context.setOffline(true);
    for (const path of ["/notifications", `/@${username}`]) {
        const response = await page.goto(path);

        await expect(home).toBeVisible();
        await expect(page).toHaveURL(path);
        expect(response?.fromServiceWorker()).toBe(true);
        expect(await response?.text()).not.toContain(serverView);
    }

    await context.setOffline(false);
    const response = await page.goto("/");

    expect(await response?.text()).toContain(serverView);
});

// The worker answers the server's pages too, redirects included.
test("logs into another account through the worker", async ({ page }) => {
    const first = newUsername("first");
    const second = newUsername("second");
    await logIn(page, first);
    await workerActive(page);
    await page.reload();

    await accountMenu(page, first).click();
    await page.getByRole("menuitem", { name: "Add account" }).click();
    await finishLogin(page, second);

    await expect(accountMenu(page, second)).toBeVisible();
});

test("registers no worker for a visitor", async ({ page }) => {
    await page.addInitScript(() => {
        navigator.serviceWorker.register = () => {
            Object.assign(globalThis, { registered: true });
            return new Promise(() => {});
        };
    });

    await page.goto("/");
    await expect(page.getByRole("button", { name: "Log in" }).first()).toBeVisible();
    // The app registers when idle, and idle callbacks run in the order they're asked for.
    await page.evaluate(() => new Promise((resolve) => requestIdleCallback(resolve)));

    expect(await page.evaluate(() => "registered" in globalThis)).toBe(false);
});
