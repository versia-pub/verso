import type { Response } from "@playwright/test";
import { expect, logIn, newUsername, post, test, tokenOf } from "./fixtures.ts";
import { makeList } from "./lists-fixtures.ts";
import { author, viewer } from "./profile-fixtures.ts";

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

test("a profile with one post counts it in the singular", async ({ page, browser }) => {
    const { username } = await author(page);
    await post(page, await tokenOf(page), "The only one");
    const other = await viewer(browser);

    await other.goto(`/@${username}`);

    const counts = other.getByRole("main").getByRole("list", { name: "Counts" });
    await expect(counts.getByText("1 Post", { exact: true })).toBeVisible();
});

test("following and unfollowing from a profile updates the button and the count", async ({ page, browser }) => {
    const { username } = await author(page);
    const other = await viewer(browser);

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    // A second follow or unfollow is ignored while one is being made.
    const followed = other.waitForResponse((response) =>
        new URL(response.url()).pathname.endsWith("/follow")
    );
    await main.getByRole("button", { name: `Follow @${username}` }).click();
    await expect(main.getByRole("button", { name: /^Following @/ })).toBeVisible();
    await expect(main.getByRole("link", { name: "1 Follower", exact: true })).toBeVisible();
    await followed;

    await main.getByRole("button", { name: /^Following @/ }).click();
    await expect(main.getByRole("button", { name: `Follow @${username}` })).toBeVisible();
    await expect(main.getByRole("link", { name: "0 Followers" })).toBeVisible();
});

test("muting from a profile's menu takes the options and shows a Muted badge", async ({ page, browser }) => {
    const { username } = await author(page);
    const other = await viewer(browser);

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    await main.getByRole("button", { name: `More for @${username}` }).click();

    const menu = other.getByRole("dialog", { name: `More for @${username}` });
    await menu.getByRole("button", { name: "Mute…" }).click();
    await expect(menu.getByRole("checkbox", { name: "Hide notifications too" })).toBeFocused();
    await expect(menu.getByRole("checkbox", { name: "Hide notifications too" })).toBeChecked();
    await menu.getByRole("checkbox", { name: "Hide notifications too" }).uncheck();
    await menu.getByLabel("Duration").selectOption({ label: "1 day" });

    const request = other.waitForRequest((sent) =>
        sent.method() === "POST" &&
        /^\/api\/v1\/accounts\/[^/]+\/mute$/.test(new URL(sent.url()).pathname)
    );
    await menu.getByRole("button", { name: "Mute", exact: true }).click();

    expect((await request).postDataJSON()).toEqual({ notifications: false, duration: 86400 });
    await expect(main.getByText("Muted", { exact: true })).toBeVisible();
    await expect(menu).toBeHidden();

    await main.getByRole("button", { name: `More for @${username}` }).click();
    await expect(menu.getByRole("button", { name: "Unmute" })).toBeVisible();
    await expect(menu.getByRole("group")).toBeHidden();
    await menu.getByRole("button", { name: "Unmute" }).click();
    await expect(main.getByText("Muted", { exact: true })).toBeHidden();
});

test("adding to a list from a profile's menu sends at once and is kept", async ({ page, browser }) => {
    const { username } = await author(page);
    const other = await viewer(browser);
    const headers = { Authorization: `Bearer ${await tokenOf(other)}` };

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    await main.getByRole("button", { name: `Follow @${username}` }).click();
    await expect(main.getByRole("button", { name: /^Following @/ })).toBeVisible();

    const looked = await other.request.get(`/api/v1/accounts/lookup?acct=${username}`, { headers });
    expect(looked.ok(), await looked.text()).toBe(true);
    const { id } = await looked.json() as { id: string };

    const title = `Friends ${crypto.randomUUID().slice(0, 8)}`;
    const token = await tokenOf(other);
    for (const name of [title, `Work ${title}`]) await makeList(other, token, name);

    const menu = other.getByRole("dialog", { name: `More for @${username}` });
    const open = async () => {
        await main.getByRole("button", { name: `More for @${username}` }).click();
        await menu.getByRole("button", { name: "Add to list…" }).click();
    };
    await open();

    const lists = menu.getByRole("group", { name: "Lists" });
    const box = lists.getByRole("checkbox", { name: title, exact: true });
    await expect(box).not.toBeChecked();
    await expect(lists.getByRole("checkbox")).toHaveCount(2);

    const changed = (method: string) => (sent: Response) =>
        sent.request().method() === method &&
        /^\/api\/v1\/lists\/[^/]+\/accounts$/.test(new URL(sent.url()).pathname);

    const added = other.waitForResponse(changed("POST"));
    await box.check();

    const add = await added;
    expect(add.ok()).toBe(true);
    expect(add.request().postDataJSON()).toEqual({ account_ids: [id] });
    await expect(box).toBeChecked();

    await other.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await open();
    await expect(box).toBeChecked();

    const removed = other.waitForResponse(changed("DELETE"));
    await box.uncheck();

    const remove = await removed;
    expect(remove.ok()).toBe(true);
    expect(remove.request().postDataJSON()).toEqual({ account_ids: [id] });

    await other.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await open();
    await expect(box).not.toBeChecked();

    await lists.getByRole("button", { name: "Back" }).click();
    await expect(menu.getByRole("button", { name: "Add to list…" })).toBeFocused();
});

test("a profile's lists panel retries a failed load, and keeps loaded lists when a reload fails", async ({ page, browser }) => {
    const { username } = await author(page);
    const other = await viewer(browser);

    const title = `Friends ${crypto.randomUUID().slice(0, 8)}`;
    await makeList(other, await tokenOf(other), title);

    let failing = true;
    await other.route(
        (url) => url.pathname === "/api/v1/lists",
        (route) =>
            failing ? route.fulfill({ status: 500, json: { error: "Down" } }) : route.fallback(),
    );

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    await main.getByRole("button", { name: `Follow @${username}` }).click();
    await expect(main.getByRole("button", { name: /^Following @/ })).toBeVisible();

    const menu = other.getByRole("dialog", { name: `More for @${username}` });
    const open = async () => {
        await main.getByRole("button", { name: `More for @${username}` }).click();
        await menu.getByRole("button", { name: "Add to list…" }).click();
    };
    await open();

    const lists = menu.getByRole("group", { name: "Lists" });
    const status = lists.getByRole("status");
    const box = lists.getByRole("checkbox", { name: title, exact: true });
    await expect(status).toContainText("Couldn’t load your lists.");
    await expect(box).toBeHidden();

    failing = false;
    await status.getByRole("button", { name: "Retry" }).click();

    await expect(box).toBeVisible();
    await expect(menu).toBeVisible();
    await expect(lists.getByRole("checkbox").first()).toBeFocused();
    await expect(status).toBeEmpty();

    await other.keyboard.press("Escape");
    failing = true;
    await open();

    await expect(status).toContainText("Couldn’t load your lists.");
    await expect(box).toBeVisible();
});

test("a profile's menu can't add to a list until the viewer follows the account", async ({ page, browser }) => {
    const { username } = await author(page);
    const other = await viewer(browser);

    await other.goto(`/@${username}`);

    await other.getByRole("main").getByRole("button", { name: `More for @${username}` }).click();

    const item = other.getByRole("dialog", { name: `More for @${username}` }).getByRole("button", {
        name: "Add to list…",
    });
    await expect(item).toHaveAttribute("aria-disabled", "true");
    await expect(item).toHaveAccessibleDescription("Follow to add to lists");

    // Playwright waits forever for an aria-disabled button to be enabled.
    await item.click({ force: true });
    await expect(other.getByRole("group", { name: "Lists" })).toBeHidden();
});

test("a note on a profile is added from the menu, saved on blur and kept", async ({ page, browser }) => {
    const { username } = await author(page);
    const other = await viewer(browser);

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    const field = main.getByLabel("Note, only you see it");
    await expect(field).toBeHidden();

    await main.getByRole("button", { name: `More for @${username}` }).click();
    await other.getByRole("dialog", { name: `More for @${username}` }).getByRole("button", {
        name: "Add note",
    }).click();
    await expect(field).toBeFocused();

    const text = "Met at the conf\nlikes Rust 🦀";
    await field.fill(text);

    const request = other.waitForRequest((sent) =>
        sent.method() === "POST" &&
        /^\/api\/v1\/accounts\/[^/]+\/note$/.test(new URL(sent.url()).pathname)
    );
    await other.keyboard.press("Tab");

    expect((await request).postDataJSON()).toEqual({ comment: text });
    await expect(main.getByText("Saved", { exact: true })).toBeVisible();

    await other.reload();
    await expect(field).toHaveValue(text);

    await main.getByRole("button", { name: `More for @${username}` }).click();
    await expect(
        other.getByRole("dialog", { name: `More for @${username}` }).getByRole("button", {
            name: "Add note",
        }),
    ).toBeHidden();
});

test("a refused note keeps the text and the next blur sends it again", async ({ page, browser }) => {
    const { username } = await author(page);
    const other = await viewer(browser);

    await other.goto(`/@${username}`);

    const notePath = /\/api\/v1\/accounts\/[^/]+\/note$/;
    await other.route(notePath, (route) => route.fulfill({ status: 500, body: "{}" }));

    const main = other.getByRole("main");
    const field = main.getByLabel("Note, only you see it");
    await main.getByRole("button", { name: `More for @${username}` }).click();
    await other.getByRole("dialog", { name: `More for @${username}` }).getByRole("button", {
        name: "Add note",
    }).click();
    await field.fill("Try me");
    await other.keyboard.press("Tab");

    await expect(other.getByText("Couldn’t save your note.")).toBeVisible();
    await expect(field).toHaveValue("Try me");

    await other.unroute(notePath);
    await field.focus();

    const request = other.waitForRequest((sent) =>
        sent.method() === "POST" && notePath.test(new URL(sent.url()).pathname)
    );
    await other.keyboard.press("Tab");

    expect((await request).postDataJSON()).toEqual({ comment: "Try me" });
    await expect(main.getByText("Saved", { exact: true })).toBeVisible();
});

test("emptying a note saves it empty and hides the field", async ({ page, browser }) => {
    const { username } = await author(page);
    const other = await viewer(browser);

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    const field = main.getByLabel("Note, only you see it");
    await main.getByRole("button", { name: `More for @${username}` }).click();
    await other.getByRole("dialog", { name: `More for @${username}` }).getByRole("button", {
        name: "Add note",
    }).click();
    await field.fill("Remember this");
    await other.keyboard.press("Tab");
    await expect(main.getByText("Saved", { exact: true })).toBeVisible();

    await field.focus();
    await field.fill("");

    const request = other.waitForRequest((sent) =>
        sent.method() === "POST" &&
        /^\/api\/v1\/accounts\/[^/]+\/note$/.test(new URL(sent.url()).pathname)
    );
    await other.keyboard.press("Tab");

    expect((await request).postDataJSON()).toEqual({ comment: "" });
    await expect(field).toBeHidden();

    await other.reload();
    await expect(main.getByText(`@${username}`, { exact: true })).toBeVisible();
    await expect(field).toBeHidden();
});

test("blocking from a profile's menu asks first", async ({ page, browser }) => {
    const { username } = await author(page);
    const other = await viewer(browser);

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    const menu = other.getByRole("dialog", { name: `More for @${username}` });
    await main.getByRole("button", { name: `More for @${username}` }).click();
    await menu.getByRole("button", { name: "Block…" }).click();
    await menu.getByRole("button", { name: "Cancel" }).click();
    await expect(menu.getByRole("button", { name: "Block…" })).toBeFocused();
    await expect(main.getByRole("button", { name: `Follow @${username}` })).toBeVisible();

    await menu.getByRole("button", { name: "Block…" }).click();

    // Unblocking does nothing until the block is answered.
    const blocked = other.waitForResponse((response) =>
        response.request().method() === "POST" &&
        /^\/api\/v1\/accounts\/[^/]+\/block$/.test(new URL(response.url()).pathname)
    );
    await menu.getByRole("button", { name: "Block", exact: true }).click();
    await (await blocked).finished();
    await expect(main.getByRole("button", { name: `Unblock @${username}`, exact: true }))
        .toBeVisible();

    await main.getByRole("button", { name: `More for @${username}` }).click();
    await menu.getByRole("button", { name: "Unblock" }).click();
    await expect(main.getByRole("button", { name: `Follow @${username}` })).toBeVisible();
});

test("your own profile has no follow button or menu", async ({ page }) => {
    const { username, name } = await author(page);
    // The buttons of other profiles show once this is in.
    const relationship = page.waitForResponse((response) =>
        new URL(response.url()).pathname === "/api/v1/accounts/relationships"
    );

    await page.goto(`/@${username}`);

    const main = page.getByRole("main");
    await expect(main.locator(".profile-header__name")).toHaveText(name);
    await (await relationship).finished();
    await page.evaluate(
        "new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))",
    );
    await expect(main.locator(".profile-header__actions")).toHaveCount(0);
});

test("the bar of another account's profile has Back, and your own has none", async ({ page, browser }) => {
    const { username } = await author(page);
    const other = await viewer(browser);
    const bar = other.locator(".profile-page .panel__bar");

    await other.goto("/explore/local");
    await other.goto(`/@${username}`);
    await bar.getByRole("link", { name: "Back" }).click();

    await expect(other).toHaveURL(/\/explore\/local$/);

    await page.goto(`/@${username}`);

    await expect(page.getByRole("main").locator(".profile-header__name")).toBeVisible();
    await expect(page.locator(".profile-page .panel__bar").getByRole("link")).toHaveCount(0);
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
    await context.close();
});

test("a profile shows its pinned post first, once, and the tabs keep the header", async ({ page, browser }) => {
    const { username } = await author(page);
    const token = await tokenOf(page);
    const tag = crypto.randomUUID().slice(0, 8);
    const other = await viewer(browser);
    // Posts leaves out replies to others only, as Mastodon does, so the reply is to the viewer.
    const theirs = await post(other, await tokenOf(other), `Theirs ${tag}`);
    const pinned = await post(page, token, `Pinned ${tag}`);
    await post(page, token, `Plain ${tag}`);
    await post(page, token, `Reply ${tag}`, { in_reply_to_id: theirs.id });
    const pin = await page.request.post(`/api/v1/statuses/${pinned.id}/pin`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    expect(pin.ok(), await pin.text()).toBe(true);
    const loads: string[] = [];
    other.on("request", (request) => {
        const url = new URL(request.url());
        if (/^\/api\/v1\/accounts\/[^/]+\/statuses$/.test(url.pathname)) loads.push(url.search);
    });

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    const posts = main.getByRole("article");
    await expect(posts).toHaveCount(2);
    const firstPages = loads.filter((search) => !search.includes("max_id"));
    expect(firstPages.filter((search) => search.includes("pinned=true"))).toHaveLength(1);
    expect(firstPages.filter((search) => !search.includes("pinned=true"))).toHaveLength(1);
    await expect(posts.first()).toContainText(`Pinned ${tag}`);
    await expect(posts.first().getByText("Pinned", { exact: true })).toBeVisible();
    await expect(posts.last()).toContainText(`Plain ${tag}`);
    await expect(main.getByText("Pinned", { exact: true })).toHaveCount(1);
    await expect(main.getByText(`Reply ${tag}`)).toHaveCount(0);

    const nav = main.getByRole("navigation", { name: "Profile sections" });
    await expect(nav.getByRole("link", { name: "Posts", exact: true })).toHaveAttribute(
        "aria-current",
        "page",
    );
    await expect(nav.getByRole("link", { name: "Media" })).toHaveAttribute(
        "href",
        `/@${username}/media`,
    );

    const name = main.locator(".profile-header__name");
    await name.evaluate((element) => element.setAttribute("data-kept", ""));

    await nav.getByRole("link", { name: "Posts & replies" }).click();

    await expect(other).toHaveURL(`/@${username}/with_replies`);
    await expect(nav.getByRole("link", { name: "Posts & replies" })).toHaveAttribute(
        "aria-current",
        "page",
    );
    await expect(main.getByText(`Reply ${tag}`)).toBeVisible();
    await expect(main.getByText("Pinned", { exact: true })).toHaveCount(0);
    await expect(main.locator(".profile-header__name[data-kept]")).toBeVisible();
    await expect(main.getByText("Loading profile…")).toHaveCount(0);

    await nav.getByRole("link", { name: "Posts", exact: true }).click();

    await expect(other).toHaveURL(`/@${username}`);
    await expect(posts).toHaveCount(2);
    await expect(posts.first()).toContainText(`Pinned ${tag}`);
    await expect(main.getByText(`Reply ${tag}`)).toHaveCount(0);
});

test("a profile's own tab address opens that tab, and an empty tab says so", async ({ page, browser }) => {
    const { username } = await author(page);
    const other = await viewer(browser);

    await other.goto(`/@${username}/media`);

    const main = other.getByRole("main");
    await expect(main.getByText("No media yet")).toBeVisible();
    await expect(main.getByRole("link", { name: "Media" })).toHaveAttribute("aria-current", "page");
});

test("an account that hides its media has no media tab, and its address shows the posts", async ({ page, browser }) => {
    const { username } = await author(page);
    const update = await page.request.patch("/api/v1/profile", {
        headers: { Authorization: `Bearer ${await tokenOf(page)}` },
        data: { show_media: false },
    });
    expect(update.ok(), await update.text()).toBe(true);
    const other = await viewer(browser);

    await other.goto(`/@${username}/media`);

    const main = other.getByRole("main");
    await expect(other).toHaveURL(`/@${username}`);
    await expect(main.getByRole("link", { name: "Posts & replies" })).toBeVisible();
    await expect(main.getByRole("link", { name: "Media" })).toHaveCount(0);
});

test.describe("a missing profile", () => {
    test.use({ ignoredConsoleErrors: [/status of 404/] });

    test("says so, with a way home", async ({ page }) => {
        await logIn(page, newUsername("lookup"));

        await page.goto("/@nobody_here_at_all");

        const main = page.getByRole("main");
        await expect(main.getByRole("heading", { name: "Account not found" })).toBeAttached();
        await expect(main.getByText("It doesn’t exist, or you can’t see it.")).toBeVisible();
        await expect(page).toHaveTitle("Account not found - Verso");
        await main.getByRole("link", { name: "Back to Home" }).click();
        await expect(page).toHaveURL(/\/$/);
    });
});

test("a profile shows no posts until its pinned post is loaded", async ({ page, browser }) => {
    const { username } = await author(page);
    const token = await tokenOf(page);
    const tag = crypto.randomUUID().slice(0, 8);
    const other = await viewer(browser);
    const pinned = await post(page, token, `Pinned ${tag}`);
    await post(page, token, `Plain ${tag}`);
    const pin = await page.request.post(`/api/v1/statuses/${pinned.id}/pin`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    expect(pin.ok(), await pin.text()).toBe(true);
    const release = Promise.withResolvers<void>();
    await other.route(/\/api\/v1\/accounts\/[^/]+\/statuses\?.*pinned=true/, async (route) => {
        await release.promise;
        await route.continue();
    });
    const plain = other.waitForResponse((response) => {
        const url = response.url();

        return /\/api\/v1\/accounts\/[^/]+\/statuses\?/.test(url) && !url.includes("pinned=true");
    });

    await other.goto(`/@${username}`);
    await plain;

    const main = other.getByRole("main");
    const posts = main.getByRole("article");
    await expect(posts).toHaveCount(0);
    await expect(main.getByText("Loading posts…")).toBeVisible();

    release.resolve();

    await expect(posts).toHaveCount(2);
    await expect(posts.first()).toContainText(`Pinned ${tag}`);
    await expect(posts.first().getByText("Pinned", { exact: true })).toBeVisible();
});

test("a failed pinned load shows a notice above the posts, and Retry brings the pinned post back", async ({ page, browser }) => {
    const { username } = await author(page);
    const token = await tokenOf(page);
    const tag = crypto.randomUUID().slice(0, 8);
    const other = await viewer(browser);
    const pinned = await post(page, token, `Pinned ${tag}`);
    await post(page, token, `Plain ${tag}`);
    const pin = await page.request.post(`/api/v1/statuses/${pinned.id}/pin`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    expect(pin.ok(), await pin.text()).toBe(true);
    const failing = /\/api\/v1\/accounts\/[^/]+\/statuses\?.*pinned=true/;
    await other.route(failing, (route) => route.fulfill({ status: 500, body: "{}" }));

    await other.goto(`/@${username}`);

    const main = other.getByRole("main");
    const posts = main.getByRole("article");
    const notice = main.getByRole("alert").filter({ hasText: "Couldn’t load pinned posts." });
    await expect(notice).toBeVisible();
    await expect(posts.filter({ hasText: `Plain ${tag}` })).toBeVisible();
    await expect(main.getByText("Pinned", { exact: true })).toHaveCount(0);

    await other.unroute(failing);
    const release = Promise.withResolvers<void>();
    await other.route(failing, async (route) => {
        await release.promise;
        await route.continue();
    });
    await main.getByRole("button", { name: "Retry" }).click();

    await expect(notice).toBeVisible();
    await expect(posts.filter({ hasText: `Plain ${tag}` })).toBeVisible();

    release.resolve();

    await expect(notice).toHaveCount(0);
    await expect(posts.first()).toContainText(`Pinned ${tag}`);
    await expect(posts.first().getByText("Pinned", { exact: true })).toBeVisible();
});
