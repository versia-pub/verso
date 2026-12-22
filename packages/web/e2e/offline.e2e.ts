import {
    accountMenu,
    expect,
    finishLogin,
    logIn,
    newUsername,
    post,
    test,
    tokenOf,
} from "./fixtures.ts";
import { expectSaved } from "./launch-fixtures.ts";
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

test("shows the saved posts and a notice when launched without a connection, until it is back", async ({ page, context }) => {
    await logIn(page, newUsername("cached"));
    await workerActive(page);
    const text = `saved ${crypto.randomUUID().slice(0, 8)}`;
    await post(page, await tokenOf(page), text, { visibility: "private" });
    await page.goto("/");
    await expectSaved(page, text);

    await context.setOffline(true);
    const response = await page.reload();

    expect(response?.fromServiceWorker()).toBe(true);
    await expect(page.getByRole("article").filter({ hasText: text })).toBeVisible();
    await expect(page.locator(".app-shell__alerts > div").filter({ hasText: "Can't connect." }))
        .toBeVisible({ timeout: 10_000 });
    // Notifications aren't saved, so their panel has its own error.
    await expect(page.getByText(/Couldn't load/)).toHaveText("Couldn't load notifications.");

    await context.setOffline(false);
    // The browser doesn't fire it where there is no network, as in the Nix sandbox.
    await page.evaluate(() => dispatchEvent(new Event("online")));

    await expect(page.locator(".app-shell__alerts > div")).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByText(/Couldn't load/)).toHaveCount(0);
    await expect(page.getByRole("article").filter({ hasText: text })).toBeVisible();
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
