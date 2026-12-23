import { expect, test, tokenOf } from "./fixtures.ts";
import { author, followAs, member, viewer } from "./profile-fixtures.ts";

test("the counts open the follow lists, which keep the header and follow from their rows", async ({ page, browser }) => {
    const { username } = await author(page);
    const token = await tokenOf(page);
    const fan = await member(browser, "fan");
    const pal = await member(browser, "pal");
    await followAs(fan.page, fan.token, username);
    await followAs(page, token, pal.username);
    const other = await viewer(browser);

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    await main.getByRole("link", { name: "1 Follower" }).click();

    await expect(other).toHaveURL(`/@${username}/followers`);
    await expect(main.locator(".profile-header__name")).toBeVisible();
    const lists = main.getByRole("navigation", { name: "Follow lists" });
    await expect(lists.getByRole("link", { name: "Followers" })).toHaveAttribute(
        "aria-current",
        "page",
    );

    const row = main.getByRole("listitem").filter({ hasText: `@${fan.username}` });
    await expect(row.getByRole("link", { name: fan.username })).toHaveAttribute(
        "href",
        `/@${fan.username}`,
    );
    await row.getByRole("button", { name: `Follow @${fan.username}` }).click();
    await expect(row.getByRole("button", { name: /^Following @/ })).toBeVisible();

    await lists.getByRole("link", { name: "Following" }).click();

    await expect(other).toHaveURL(`/@${username}/following`);
    await expect(main.getByRole("link", { name: pal.username })).toBeVisible();
    await expect(main.getByRole("link", { name: fan.username })).toHaveCount(0);

    await main.getByRole("link", { name: "Posts", exact: true }).click();

    await expect(other).toHaveURL(`/@${username}`);
    await expect(main.getByRole("navigation", { name: "Profile sections" })).toBeVisible();
});

for (const width of [320, 390]) {
    test(`a follow list fits a ${width}px screen at 200% text size`, async ({ page, browser }) => {
        const { username } = await author(page);
        const fan = await member(browser, "fan");
        await followAs(fan.page, fan.token, username);
        await page.setViewportSize({ width, height: 844 });

        await page.goto(`/@${username}/followers`);
        await page.addStyleTag({ content: ":root { font-size: 200%; }" });

        const row = page.getByRole("main").getByRole("listitem")
            .filter({ hasText: `@${fan.username}` });
        await expect(row.getByRole("button", { name: /^Follow/ })).toBeVisible();
        expect(
            await page.evaluate(() =>
                document.documentElement.scrollWidth <= document.documentElement.clientWidth
            ),
        ).toBe(true);
    });
}

test("a list with more than a page loads the rest and ends", async ({ page, browser, baseURL }) => {
    test.setTimeout(180_000);
    if (baseURL === undefined) throw new Error("There is no base URL");

    const { createSignIn } = await import("../src/lib/dev/sign-in.ts");
    const { username } = await author(page);
    const context = await browser.newContext();
    const signIn = createSignIn({
        origin: baseURL,
        visit: async (url) => (await context.request.get(url.href)).url(),
    });
    // The server pages by 40.
    const count = 41;
    const tokens = await Promise.all(
        Array.from(
            { length: count },
            (_, i) => signIn(`crowd${i}_${crypto.randomUUID().slice(0, 8)}`),
        ),
    );
    for (const token of tokens) await followAs(page, token, username);
    const other = await viewer(browser);

    await other.goto(`/@${username}/followers`);

    const main = other.getByRole("main");
    const rows = main.getByRole("listitem").filter({ has: other.locator(".profile-person") });
    await expect(rows.nth(39)).toBeVisible();
    await rows.nth(39).scrollIntoViewIfNeeded();
    await expect(rows).toHaveCount(count);
    await expect(main.getByText("You're all caught up.")).toBeVisible();

    await context.close();
});

test("focus on Load more follows the footer to the end of the list", async ({ page, browser, baseURL }) => {
    test.setTimeout(180_000);
    if (baseURL === undefined) throw new Error("There is no base URL");

    const { createSignIn } = await import("../src/lib/dev/sign-in.ts");
    const { username } = await author(page);
    const context = await browser.newContext();
    const signIn = createSignIn({
        origin: baseURL,
        visit: async (url) => (await context.request.get(url.href)).url(),
    });
    // The server pages by 40.
    const tokens = await Promise.all(
        Array.from(
            { length: 41 },
            (_, i) => signIn(`crowd${i}_${crypto.randomUUID().slice(0, 8)}`),
        ),
    );
    for (const token of tokens) await followAs(page, token, username);
    const other = await viewer(browser);

    await other.goto(`/@${username}/followers`);

    const main = other.getByRole("main");
    const more = main.getByRole("button", { name: /^(Load more|Loading…)$/ });
    // Focusing scrolls the button near the end, which loads the last page by itself.
    await more.focus();

    await expect(main.getByText("You're all caught up.")).toBeFocused();

    await context.close();
});

test("an account that hides its lists says so to others, and shows them to itself", async ({ page, browser }) => {
    const { username, name } = await author(page);
    const hide = await page.request.patch("/api/v1/accounts/update_credentials", {
        headers: { Authorization: `Bearer ${await tokenOf(page)}` },
        data: { hide_collections: true },
    });
    expect(hide.ok(), await hide.text()).toBe(true);
    const other = await viewer(browser);

    await other.goto(`/@${username}/followers`);

    const main = other.getByRole("main");
    await expect(main.getByText(`${name} hides who follows them.`)).toBeVisible();
    await other.goto(`/@${username}/following`);
    await expect(main.getByText(`${name} hides who they follow.`)).toBeVisible();

    await page.goto(`/@${username}/followers`);

    await expect(page.getByRole("main").getByText("No followers yet.")).toBeVisible();
});

test("a row for someone the viewer already follows says Following", async ({ page, browser }) => {
    const { username } = await author(page);
    const fan = await member(browser, "fan");
    await followAs(fan.page, fan.token, username);
    const other = await member(browser, "viewer");
    await followAs(other.page, other.token, fan.username);

    await other.page.goto(`/@${username}/followers`);

    const row = other.page.getByRole("main").getByRole("listitem").filter({
        hasText: `@${fan.username}`,
    });
    await expect(row.getByRole("button", { name: `Following @${fan.username}` })).toBeVisible();
    await expect(row.getByRole("button", { name: `Follow @${fan.username}`, exact: true }))
        .toHaveCount(0);
});

test("the viewer's own row in a follow list has no follow button", async ({ page, browser }) => {
    const { username } = await author(page);
    const me = await member(browser, "me");
    const fan = await member(browser, "fan");
    await followAs(me.page, me.token, username);
    await followAs(fan.page, fan.token, username);

    await me.page.goto(`/@${username}/followers`);

    const main = me.page.getByRole("main");
    const mine = main.getByRole("listitem").filter({ hasText: `@${me.username}` });
    const theirs = main.getByRole("listitem").filter({ hasText: `@${fan.username}` });
    await expect(theirs.getByRole("button", { name: `Follow @${fan.username}` })).toBeVisible();
    await expect(mine.getByRole("link", { name: me.username })).toBeVisible();
    await expect(mine.getByRole("button")).toHaveCount(0);
});

test("switching tabs while the first list loads shows the second list only", async ({ page, browser }) => {
    const { username } = await author(page);
    const token = await tokenOf(page);
    const fan = await member(browser, "fan");
    const pal = await member(browser, "pal");
    await followAs(fan.page, fan.token, username);
    await followAs(page, token, pal.username);
    const other = await viewer(browser);

    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => release = resolve);
    await other.route("**/api/v1/accounts/*/followers*", async (route) => {
        await gate;
        await route.fallback();
    });

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    await main.getByRole("link", { name: "1 Follower" }).click();
    await main.getByRole("navigation", { name: "Follow lists" }).getByRole("link", {
        name: "Following",
    }).click();

    await expect(main.getByRole("link", { name: pal.username })).toBeVisible();

    release();

    await expect(main.getByRole("link", { name: fan.username })).toHaveCount(0);
    await expect(main.getByRole("link", { name: pal.username })).toBeVisible();
});

test("a signed-out visitor sees the rows with no follow buttons", async ({ page, browser }) => {
    const { username } = await author(page);
    const fan = await member(browser, "fan");
    await followAs(fan.page, fan.token, username);
    const context = await browser.newContext();
    const visitor = await context.newPage();

    await visitor.goto(`/@${username}/followers`);

    const main = visitor.getByRole("main");
    await expect(main.getByRole("link", { name: fan.username })).toBeVisible();
    await expect(main.getByRole("button", { name: /^Follow/ })).toHaveCount(0);

    await context.close();
});

test("a list whose follow buttons fail to load says so, and retries", async ({ page, browser }) => {
    const { username } = await author(page);
    const fan = await member(browser, "fan");
    await followAs(fan.page, fan.token, username);
    const other = await viewer(browser);

    let failing = true;
    await other.route(
        (url) => url.pathname === "/api/v1/accounts/relationships",
        (route) =>
            failing ? route.fulfill({ status: 500, json: { error: "Down" } }) : route.fallback(),
    );

    await other.goto(`/@${username}/followers`);

    const main = other.getByRole("main");
    const row = main.getByRole("listitem").filter({ hasText: `@${fan.username}` });
    const status = main.getByRole("status").filter({ hasText: "Couldn't load follow buttons." });
    await expect(row.getByRole("link", { name: fan.username })).toBeVisible();
    await expect(status).toBeVisible();
    await expect(row.getByRole("button", { name: /^Follow/ })).toHaveCount(0);

    failing = false;
    await status.getByRole("button", { name: "Retry" }).click();

    await expect(row.getByRole("button", { name: `Follow @${fan.username}` })).toBeVisible();
    await expect(status).toHaveCount(0);
    await expect(main.getByRole("list", { name: "Followers" })).toBeFocused();
});

test("a row shows the domain of a remote person only", async ({ page, browser }) => {
    const { username } = await author(page);
    const fan = await member(browser, "fan");
    await followAs(fan.page, fan.token, username);
    const other = await viewer(browser);
    await other.route("**/api/v1/accounts/*/followers*", async (route) => {
        const response = await route.fetch();
        const [account] = await response.json();
        const remote = { ...account, id: crypto.randomUUID(), acct: "ada@remote.test" };

        await route.fulfill({ response, json: [account, remote] });
    });

    await other.goto(`/@${username}/followers`);

    await expect(other.getByRole("main").locator(".account-handle")).toHaveText([
        `@${fan.username}`,
        "@ada @remote.test",
    ]);
});

test("a row's bio shows its custom emoji as pictures", async ({ page, browser }) => {
    const { username } = await author(page);
    const fan = await member(browser, "fan");
    await followAs(fan.page, fan.token, username);
    const other = await viewer(browser);
    // E2E has no admin to make an emoji, so the list names one.
    await other.route("**/api/v1/accounts/*/followers*", async (route) => {
        const response = await route.fetch();
        const json: Record<string, unknown>[] = await response.json();
        const emoji = {
            shortcode: "blob",
            url: "https://media.test/blob.png",
            static_url: "https://media.test/blob.png",
            visible_in_picker: true,
            category: null,
        };

        await route.fulfill({
            response,
            json: json.map((account) => ({
                ...account,
                note: "<p>Hi :blob:</p>",
                emojis: [emoji],
            })),
        });
    });

    await other.goto(`/@${username}/followers`);

    const bio = other.getByRole("main").locator(".profile-person__bio");
    await expect(bio).toHaveText("Hi");
    await expect(bio.getByRole("img", { name: ":blob:" })).toHaveAttribute(
        "src",
        "https://media.test/blob.png",
    );
});
