import type { Locator } from "@playwright/test";
import { accountMenu, expect, finishLogin, logIn, newUsername, test } from "./fixtures.ts";

// A WebSocket still connecting when the account logs out can reach the instance after its token is
// revoked. The app ignores the refusal, but Chrome logs it.
test.use({ ignoredConsoleErrors: [/streaming' failed: HTTP Authentication failed/] });

/** Where a menu item's label starts, after its icon or avatar. */
const labelStart = (item: Locator): Promise<number> =>
    item.evaluate((node) => {
        const label = [...node.childNodes].findLast((child) => child.textContent?.trim());
        const range = document.createRange();
        range.selectNodeContents(label ?? node);

        return range.getClientRects()[0].x;
    });

test("adds, switches between and logs out of accounts", async ({ page }) => {
    // Too long for one line of the menu.
    const first = newUsername("first_with_a_long_one");
    const second = newUsername("second");

    await logIn(page, first);

    await accountMenu(page, first).click();
    await page.getByRole("menuitem", { name: "Add account" }).click();
    await finishLogin(page, second);

    await accountMenu(page, second).click();
    const other = page.getByRole("menuitem", { name: `Switch to @${first}` });
    const add = await labelStart(page.getByRole("menuitem", { name: "Add account" }));
    expect(await labelStart(other)).toBeCloseTo(add, 0);
    expect(await labelStart(page.getByRole("menuitem", { name: "Log out" }))).toBeCloseTo(add, 0);
    expect(await other.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
    await other.click();
    await expect(accountMenu(page, first)).toBeVisible();

    await accountMenu(page, first).click();
    await page.getByRole("menuitem", { name: "Log out" }).click();
    await expect(accountMenu(page, second)).toBeVisible();
    await accountMenu(page, second).click();
    await expect(page.getByRole("menuitem", { name: `Switch to @${first}` })).toHaveCount(0);

    await page.reload();
    await expect(accountMenu(page, second)).toBeVisible();
});

test("removes the server-rendered view once the app starts", async ({ page }) => {
    const username = newUsername("view");
    await logIn(page, username);

    const response = await page.request.get(`/@${username}`);
    expect(await response.text()).toContain('<main class="verso-view"');

    await page.goto(`/@${username}`);
    await expect(accountMenu(page, username)).toBeVisible();
    await expect(page.locator("main.verso-view")).toHaveCount(0);
});
