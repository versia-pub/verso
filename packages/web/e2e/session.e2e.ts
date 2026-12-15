import { accountMenu, expect, finishLogin, logIn, newUsername, test } from "./fixtures.ts";

// A WebSocket still connecting when the account logs out can reach the instance after its token is
// revoked. The app ignores the refusal, but Chrome logs it.
test.use({ ignoredConsoleErrors: [/streaming' failed: HTTP Authentication failed/] });

test("adds, switches between and logs out of accounts", async ({ page }) => {
    const first = newUsername("first");
    const second = newUsername("second");

    await logIn(page, first);

    await accountMenu(page, first).click();
    await page.getByRole("menuitem", { name: "Add account" }).click();
    await finishLogin(page, second);

    await accountMenu(page, second).click();
    await page.getByRole("menuitem", { name: `Switch to @${first}` }).click();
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
