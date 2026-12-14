import type { Browser, Page } from "@playwright/test";
import { expect, logIn, newUsername, test, tokenOf } from "./fixtures.ts";

/** Logs in as a new account with a filled-in profile, and gives its username and what it says. */
const author = async (page: Page) => {
    const username = newUsername("profile");
    const tag = crypto.randomUUID().slice(0, 8);
    await logIn(page, username);

    const update = await page.request.patch("/api/v1/accounts/update_credentials", {
        headers: { Authorization: `Bearer ${await tokenOf(page)}` },
        data: {
            display_name: `Ada ${tag}`,
            note: `Bio ${tag}`,
            fields_attributes: [{ name: "Site", value: "https://example.com" }],
            pronouns: { en: "she/her" },
            location: "Utrecht",
            timezone: "Europe/Amsterdam",
        },
    });
    expect(update.ok(), await update.text()).toBe(true);

    return { username, name: `Ada ${tag}`, bio: `Bio ${tag}` };
};

/** A page signed in as a new account, who is not the author. */
const viewer = async (browser: Browser): Promise<Page> => {
    const page = await (await browser.newContext()).newPage();
    await logIn(page, newUsername("viewer"));

    return page;
};

test("a profile shows the name, handle, bio, chips, a field and counts", async ({ page, browser }) => {
    const { username, name, bio } = await author(page);
    const other = await viewer(browser);

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    await expect(other).toHaveTitle(`${name} (@${username}) - Verso`);
    await expect(main.getByRole("heading", { level: 1, name })).toBeAttached();
    await expect(main.locator(".profile-header__name")).toHaveText(name);
    await expect(main.getByText(`@${username}`, { exact: true })).toBeVisible();
    await expect(main.getByText(bio)).toBeVisible();
    await expect(main.getByText("she/her")).toBeVisible();
    await expect(main.getByText("Utrecht")).toBeVisible();
    await expect(main.getByText(/^Europe\/Amsterdam · /)).toBeVisible();
    await expect(main.getByRole("term")).toHaveText("Site");
    await expect(main.getByRole("definition")).toContainText("example.com");

    const counts = main.getByRole("list", { name: "Counts" });
    await expect(counts.getByText("0 Posts")).toBeVisible();
    await expect(counts.getByRole("link", { name: "0 Following" })).toHaveAttribute(
        "href",
        `/@${username}/following`,
    );
    await expect(counts.getByRole("link", { name: "0 Followers" })).toBeVisible();
    await expect(counts.getByText(/^Joined /)).toBeVisible();
});

test("following and unfollowing from a profile updates the button and the count", async ({ page, browser }) => {
    const { username } = await author(page);
    const other = await viewer(browser);

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    await main.getByRole("button", { name: `Follow @${username}` }).click();
    await expect(main.getByRole("button", { name: /^Following @/ })).toBeVisible();
    await expect(main.getByRole("link", { name: "1 Followers" })).toBeVisible();

    await main.getByRole("button", { name: /^Following @/ }).click();
    await expect(main.getByRole("button", { name: `Follow @${username}` })).toBeVisible();
    await expect(main.getByRole("link", { name: "0 Followers" })).toBeVisible();
});

test("your own profile has an edit button instead of a follow button", async ({ page }) => {
    const { username } = await author(page);

    await page.goto(`/@${username}`);

    const main = page.getByRole("main");
    await expect(main.getByRole("link", { name: "Edit profile" })).toHaveAttribute(
        "href",
        "/settings",
    );
    await expect(main.getByRole("button", { name: /^Follow/ })).toHaveCount(0);
});

test("a signed-out visitor sees the profile with no follow button", async ({ page, browser }) => {
    const { username, name, bio } = await author(page);
    const context = await browser.newContext();
    const visitor = await context.newPage();

    await visitor.goto(`/@${username}`);

    const main = visitor.getByRole("main");
    await expect(main.getByText(bio)).toBeVisible();
    await expect(main.locator(".profile-header__name")).toHaveText(name);
    await expect(main.getByRole("button", { name: /^Follow/ })).toHaveCount(0);
    await expect(main.getByRole("link", { name: "Edit profile" })).toHaveCount(0);

    await context.close();
});

test.describe("a missing profile", () => {
    test.use({ ignoredConsoleErrors: [/status of 404/] });

    test("says so", async ({ page }) => {
        await logIn(page, newUsername("lookup"));

        await page.goto("/@nobody_here_at_all");

        await expect(page.getByText("This account doesn't exist, or you can't see it."))
            .toBeVisible();
    });
});
