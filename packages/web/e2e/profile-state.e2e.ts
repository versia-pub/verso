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

// A 1x1 PNG, served for the background the lookup names.
const backgroundImage = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGN4tvIfAAUGAo7QwaiTAAAAAElFTkSuQmCC",
    "base64",
);

const backgroundUrl = "https://media.test/background.png";

/** Makes the lookup of accounts give a background, as no client of the API can set one yet. */
const giveBackground = async (page: Page, more: Record<string, unknown> = {}): Promise<void> => {
    await page.route(
        /^https:\/\/media\.test\//,
        (route) => route.fulfill({ body: backgroundImage, contentType: "image/png" }),
    );
    await page.route("**/api/v1/accounts/lookup*", async (route) => {
        const response = await route.fetch();
        const json = await response.json();

        await route.fulfill({ response, json: { ...json, background: backgroundUrl, ...more } });
    });
};

test("a suspended account shows its header and says so in place of the profile", async ({ page, browser }) => {
    const { username, name, bio } = await author(page);
    const other = await viewer(browser);
    await flagLookups(other, "suspended");

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    await expect(main.getByText("This account is suspended")).toBeVisible();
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

test("a limited profile is hidden again when another limited profile is opened after showing one", async ({ page, browser }) => {
    const { username } = await author(page);
    const fan = await member(browser, "fan");
    await followAs(fan.page, fan.token, username);
    const other = await viewer(browser);
    await flagLookups(other, "limited");

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    await main.getByRole("button", { name: "Show anyway" }).click();
    await main.getByRole("link", { name: "1 Follower" }).click();
    await main.getByRole("link", { name: fan.username, exact: true }).click();

    await expect(other).toHaveURL(`/@${fan.username}`);
    await expect(main.getByText(/^This profile has been hidden/)).toBeVisible();
    await expect(main.getByRole("list", { name: "Counts" })).toHaveCount(0);
});

test("following a limited account from its hidden view shows its profile", async ({ page, browser }) => {
    const { username, bio } = await author(page);
    const other = await viewer(browser);
    await flagLookups(other, "limited");

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    await expect(main.getByText(/^This profile has been hidden/)).toBeVisible();

    await main.getByRole("button", { name: `Follow @${username}` }).click();

    await expect(main.getByText(bio)).toBeVisible();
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

test("a background shows behind the app until the viewer hides it, and the choice stays", async ({ page, browser }) => {
    const { username, name } = await author(page);
    const other = await viewer(browser);
    await giveBackground(other);
    await other.setViewportSize({ width: 1280, height: 800 });

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    const backdrop = other.locator("img.page-backdrop");
    await expect(backdrop).toBeVisible();
    await expect(backdrop).toHaveAttribute("src", backgroundUrl);
    await expect(backdrop).toHaveCSS("position", "fixed");
    // Only the shell's own boxes are above the image beside the nav, which a covered image fails.
    // The nav's focus rings have room up to 4px from the edge.
    const stack = await other.evaluate(() =>
        document.elementsFromPoint(2, 300).map((element) =>
            element.matches(".page-backdrop")
                ? "backdrop"
                : element.matches(".app-shell")
                ? "shell"
                : element.tagName
        )
    );
    expect(stack).toEqual(["shell", "backdrop", "BODY", "HTML"]);
    await expect(main.getByText(`Background by ${name}`)).toBeVisible();

    await main.getByRole("button", { name: "Hide backgrounds" }).click();

    await expect(backdrop).toHaveCount(0);
    await expect(main.getByText("Background by")).toHaveCount(0);
    await expect(main.getByRole("button", { name: "Show backgrounds" })).toBeFocused();
    // The save waits a second for more changes.
    await expect.poll(async () => {
        const response = await other.request.get("/api/v1/web_preferences", {
            headers: { Authorization: `Bearer ${await tokenOf(other)}` },
        });

        return (await response.json()).values?.hideBackgrounds;
    }).toBe(true);

    await other.reload();

    await expect(main.getByRole("button", { name: "Show backgrounds" })).toBeVisible();
    await expect(backdrop).toHaveCount(0);

    await main.getByRole("button", { name: "Show backgrounds" }).click();

    await expect(backdrop).toBeVisible();
    await expect(main.getByRole("button", { name: "Hide backgrounds" })).toBeFocused();
});

test("on a phone the background fills the header band of an account with no header", async ({ page, browser }) => {
    const { username } = await author(page);
    const other = await viewer(browser);
    await giveBackground(other);
    await other.setViewportSize({ width: 390, height: 844 });

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    await expect(main.locator(".profile-header__image--background")).toBeVisible();
    await expect(main.locator(".profile-header__image--background"))
        .toHaveAttribute("src", backgroundUrl);
    await expect(other.locator("img.page-backdrop")).toBeHidden();
    await expect(main.getByText("Background by")).toBeVisible();

    await main.getByRole("button", { name: "Hide backgrounds" }).click();

    await expect(main.locator(".profile-header__image--background")).toHaveCount(0);
});

test("an account with no background shows no credit line", async ({ page, browser }) => {
    const { username } = await author(page);
    const other = await viewer(browser);

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    await expect(main.getByRole("list", { name: "Counts" })).toBeVisible();
    await expect(other.locator("img.page-backdrop")).toHaveCount(0);
    await expect(main.getByText("Background by")).toHaveCount(0);
    await expect(main.getByRole("button", { name: /backgrounds$/ })).toHaveCount(0);
});

test("a limited profile shows no background until it is shown anyway", async ({ page, browser }) => {
    const { username } = await author(page);
    const other = await viewer(browser);
    await giveBackground(other, { limited: true });
    await other.setViewportSize({ width: 1280, height: 800 });

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    await expect(main.getByRole("button", { name: "Show anyway" })).toBeVisible();
    await expect(other.locator("img.page-backdrop")).toHaveCount(0);
    await expect(main.getByText("Background by")).toHaveCount(0);

    await main.getByRole("button", { name: "Show anyway" }).click();

    await expect(other.locator("img.page-backdrop")).toBeVisible();
    await expect(main.getByText("Background by")).toBeVisible();
});

test("on a phone an account with its own header keeps it over the background", async ({ page, browser }) => {
    const { username } = await author(page);
    const other = await viewer(browser);
    const header = "https://media.test/header.png";
    await giveBackground(other, { header, header_static: header });
    await other.setViewportSize({ width: 390, height: 844 });

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    await expect(main.locator(".profile-header__image")).toHaveAttribute("src", header);
    await expect(main.locator(".profile-header__image--background")).toHaveCount(0);
    await expect(main.getByText("Background by")).toBeVisible();
});

test("a device that won't keep the choice says so and keeps the background", async ({ page, browser }) => {
    const { username } = await author(page);
    const other = await viewer(browser);
    await giveBackground(other);
    await other.addInitScript(() => {
        // Kept on the device, so the choice has nowhere else to go.
        localStorage.setItem(
            "verso.preferences",
            JSON.stringify({ scopes: { hideBackgrounds: "device" }, values: {} }),
        );
        Storage.prototype.setItem = new Proxy(Storage.prototype.setItem, {
            apply: (target, self, args: [string, string]) => {
                if (args[0] === "verso.preferences") {
                    throw new DOMException("Full", "QuotaExceededError");
                }

                return Reflect.apply(target, self, args);
            },
        });
    });
    await other.setViewportSize({ width: 1280, height: 800 });

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    await main.getByRole("button", { name: "Hide backgrounds" }).click();

    await expect(other.getByText("Couldn’t keep your choice on this device.")).toBeVisible();
    await expect(other.locator("img.page-backdrop")).toBeVisible();
    await expect(main.getByRole("button", { name: "Hide backgrounds" })).toBeVisible();
});
