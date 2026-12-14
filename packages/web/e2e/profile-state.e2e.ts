import type { Page } from "@playwright/test";
import { expect, test, tokenOf } from "./fixtures.ts";
import { author, followAs, member, viewer } from "./profile-fixtures.ts";

/** Makes the lookup of accounts say `flag` is true, as no admin exists to suspend or limit one. */
const flagLookups = async (page: Page, flag: "suspended" | "limited"): Promise<void> => {
    await page.route("**/api/v1/accounts/lookup*", async (route) => {
        const response = await route.fetch();
        const json = await response.json();

        await route.fulfill({ response, json: { ...json, [flag]: true } });
    });
};

test("a suspended account shows its header and says so in place of the profile", async ({ page, browser }) => {
    const { username, name, bio } = await author(page);
    const other = await viewer(browser);
    await flagLookups(other, "suspended");

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    await expect(main.getByText("This account is suspended.")).toBeVisible();
    await expect(main.locator(".profile-header__name")).toHaveText(name);
    await expect(main.getByText(bio)).toHaveCount(0);
    await expect(main.getByRole("list", { name: "Counts" })).toHaveCount(0);
    await expect(main.getByRole("navigation", { name: "Profile sections" })).toHaveCount(0);
    await expect(main.getByRole("button", { name: /^Follow @/ })).toHaveCount(0);
    await expect(main.getByRole("button", { name: `More for @${username}` })).toBeVisible();
});

test("a limited account shows a notice until the viewer shows it anyway", async ({ page, browser }) => {
    const { username, bio } = await author(page);
    const other = await viewer(browser);
    await flagLookups(other, "limited");

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    await expect(main.getByText(/^This profile has been hidden by the moderators of .+\.$/))
        .toBeVisible();
    await expect(main.getByRole("button", { name: `Follow @${username}` })).toBeVisible();
    await expect(main.getByText(bio)).toHaveCount(0);
    await expect(main.getByRole("list", { name: "Counts" })).toHaveCount(0);
    await expect(main.getByRole("navigation", { name: "Profile sections" })).toHaveCount(0);

    await main.getByRole("button", { name: "Show anyway" }).click();

    await expect(main.getByText(bio)).toBeVisible();
    await expect(main.getByRole("list", { name: "Counts" })).toBeVisible();
    await expect(main.getByText(/^This profile has been hidden/)).toHaveCount(0);
});

test("a limited account the viewer follows shows in full", async ({ page, browser }) => {
    const { username, bio } = await author(page);
    const { page: other, token } = await member(browser, "follower");
    await followAs(other, token, username);
    await flagLookups(other, "limited");

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    await expect(main.getByText(bio)).toBeVisible();
    await expect(main.getByText(/^This profile has been hidden/)).toHaveCount(0);
});

test("an account that moved links to its new account and keeps its own profile", async ({ page, browser }) => {
    const { username: oldName, name, bio } = await author(page);
    const old = await tokenOf(page);
    const { page: next, username: newName, token: current } = await member(browser, "moved_to");
    const headers = (token: string) => ({ Authorization: `Bearer ${token}` });

    const previous = await next.request.put("/api/v1/migration/previous", {
        headers: headers(current),
        data: { acct: oldName },
    });
    expect(previous.ok(), await previous.text()).toBe(true);
    const moved = await page.request.post("/api/v1/migration/move", {
        headers: headers(old),
        data: { acct: newName },
    });
    expect(moved.ok(), await moved.text()).toBe(true);
    const other = await viewer(browser);

    await other.goto(`/@${oldName}`);

    const main = other.getByRole("main");
    await expect(main.getByText(`${name} has moved to a new account:`)).toBeVisible();
    await expect(main.locator(".profile-moved").getByRole("link", { name: newName, exact: true }))
        .toHaveAttribute("href", `/@${newName}`);
    await expect(main.getByRole("button", { name: `Follow @${newName}` })).toBeVisible();
    await expect(main.getByText(bio)).toBeVisible();
    await expect(main.getByRole("list", { name: "Counts" })).toBeVisible();
    await expect(main.getByRole("navigation", { name: "Profile sections" })).toBeVisible();
});
