import type { Locator, Page } from "@playwright/test";
import {
    expect,
    logIn,
    newText,
    newUsername,
    post,
    switcher,
    test,
    timelineMenu,
    tokenOf,
} from "./fixtures.ts";
import { makeList } from "./lists-fixtures.ts";
import {
    item,
    items,
    opener,
    openMenu,
    postMenu,
    postWith,
    remotePost,
    toast,
} from "./post-menu-fixtures.ts";
import { followAs, member } from "./profile-fixtures.ts";

/** Picks `name` in the menu of `target`, which copies, and returns what reached the clipboard. */
const copied = async (target: Locator, name: string, done: string): Promise<string> => {
    const menu = await openMenu(target);
    await item(menu, name).click();
    await expect(toast(target.page(), done)).toBeVisible();

    return target.page().evaluate(() => navigator.clipboard.readText());
};

test("a visitor gets the copies, an author their own post's items, and another account the items about its author", async ({ page, browser }) => {
    const author = await member(browser, "author");
    const text = newText("seen");
    const { id } = await post(author.page, author.token, text);
    const path = `/@${author.username}/${id}`;

    await page.goto(path);
    const visitor = await openMenu(postWith(page, text));
    await expect(items(visitor)).toHaveText(["Copy link", "Copy text", "Copy API response"]);

    await author.page.goto(path);
    const own = await openMenu(postWith(author.page, text));
    await expect(items(own)).toHaveText([
        "Edit",
        "Copy link",
        "Copy text",
        "Copy API response",
        "Mute conversation",
        "Pin to profile",
        "Delete and redraft…",
        "Delete…",
    ]);

    const other = await member(browser, "viewer");
    await other.page.goto(path);
    const theirs = await openMenu(postWith(other.page, text));
    await expect(items(theirs)).toHaveText([
        "Follow",
        /^\s*Add to list…/,
        "Copy link",
        "Copy text",
        "Copy API response",
        "Mute conversation",
        "Mute…",
        "Block…",
        "Report post…",
    ]);
});

test("the link, the text under its warning with its line breaks, and the API response reach the clipboard", async ({ page, context, baseURL }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const username = newUsername("copy");
    await logIn(page, username);
    const marker = newText("first");
    const { id } = await post(page, await tokenOf(page), `${marker}\nsecond\n\nthird`, {
        spoiler_text: "Careful",
    });
    await page.goto(`/@${username}/${id}`);
    const target = page.getByRole("article");

    const link = await copied(target, "Copy link", "Link copied.");
    const text = await copied(target, "Copy text", "Text copied.");
    const response = await copied(target, "Copy API response", "API response copied.");

    expect(link).toBe(`${baseURL}/@${username}/${id}`);
    expect(text).toBe(`Careful\n\n${marker}\nsecond\n\nthird`);
    expect(JSON.parse(response).id).toBe(id);
});

test.describe("a post from elsewhere", () => {
    // Its media is at `remote.test`, which the browser can't reach.
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    test("links to its own server for the original, and to this one for the copy", async ({ page, context, baseURL }) => {
        test.setTimeout(90_000);
        await context.grantPermissions(["clipboard-read", "clipboard-write"]);
        await logIn(page, newUsername("near"));
        const far = await remotePost(page, baseURL, newText("elsewhere"));
        await page.goto(`/@${far.acct}/${far.id}`);
        const target = page.getByRole("article");

        const link = await copied(target, "Copy link", "Link copied.");
        const original = await copied(target, "Copy original link", "Original link copied.");
        const menu = await openMenu(target);
        const open = menu.getByRole("link", { name: "Open original" });

        expect(link).toBe(`${baseURL}/@${far.acct}/${far.id}`);
        expect(original).toBe(far.url);
        expect(new URL(original).origin).toBe("https://remote.test");
        await expect(open).toHaveAttribute("href", far.url);
        await expect(open).toHaveAttribute("target", "_blank");
    });
});

test("a muted conversation and a pinned post survive a reload, and the same items undo them", async ({ page }) => {
    const username = newUsername("pin");
    await logIn(page, username);
    const text = newText("pinned");
    const { id } = await post(page, await tokenOf(page), text);
    const target = postWith(page, text);
    const pinned = target.filter({ has: page.getByText("Pinned", { exact: true }) });
    const thread = `/@${username}/${id}`;
    await page.goto(thread);

    await item(await openMenu(target), "Mute conversation").click();
    await expect(toast(page, "Conversation muted.")).toBeVisible();
    await item(await openMenu(target), "Pin to profile").click();
    await expect(toast(page, "Pinned to your profile.")).toBeVisible();

    await page.goto(`/@${username}`);
    await expect(pinned).toHaveCount(1);
    await page.reload();
    await expect(pinned).toHaveCount(1);

    await page.goto(thread);
    let menu = await openMenu(target);
    await expect(item(menu, "Unpin from profile")).toBeVisible();
    await item(menu, "Unmute conversation").click();
    await expect(toast(page, "Conversation unmuted.")).toBeVisible();
    await item(await openMenu(target), "Unpin from profile").click();
    await expect(toast(page, "Unpinned from your profile.")).toBeVisible();

    await page.reload();
    menu = await openMenu(target);
    await expect(item(menu, "Mute conversation")).toBeVisible();
    await expect(item(menu, "Pin to profile")).toBeVisible();
    await page.goto(`/@${username}`);
    await expect(target).toHaveCount(1);
    await expect(pinned).toHaveCount(0);
});

test("following from a post lets its author be added to a list, and unfollowing takes that away", async ({ page, browser }) => {
    const author = await member(browser, "author");
    const text = newText("listed");
    const { id, account } = await post(author.page, author.token, text);
    await logIn(page, newUsername("viewer"));
    const token = await tokenOf(page);
    const headers = { Authorization: `Bearer ${token}` };
    const title = newText("Friends");
    const list = await makeList(page, token, title);
    await page.goto(`/@${author.username}/${id}`);
    const target = postWith(page, text);

    let menu = await openMenu(target);
    await expect(item(menu, "Add to list…")).toHaveAttribute("aria-disabled", "true");
    await item(menu, "Follow").click();
    await expect(toast(page, `Following @${author.username}.`)).toBeVisible();

    menu = await openMenu(target);
    await expect(item(menu, "Unfollow")).toBeVisible();
    await item(menu, "Add to list…").click();
    await menu.getByRole("checkbox", { name: title, exact: true }).check();
    await expect.poll(async () => {
        const members = await page.request.get(`/api/v1/lists/${list}/accounts`, { headers });

        return (await members.json() as { id: string }[]).map((found) => found.id);
    }).toEqual([account.id]);
    await item(menu, "Back").click();
    await item(menu, "Unfollow").click();
    await expect(toast(page, `Unfollowed @${author.username}.`)).toBeVisible();

    menu = await openMenu(target);
    await expect(item(menu, "Follow")).toBeVisible();
    await expect(item(menu, "Add to list…")).toHaveAttribute("aria-disabled", "true");
});

test("makes a list from a post's menu, with its author in it", async ({ page, browser }) => {
    const author = await member(browser, "author");
    const text = newText("new list");
    const { id, account } = await post(author.page, author.token, text);
    await logIn(page, newUsername("viewer"));
    const token = await tokenOf(page);
    await followAs(page, token, author.username);
    await page.goto(`/@${author.username}/${id}`);
    const menu = await openMenu(postWith(page, text));
    await item(menu, "Add to list…").click();
    const field = menu.getByRole("textbox", { name: "New list" });

    // Keys that move through a menu's items.
    await field.pressSequentially("Print night");
    await field.press("Home");
    await field.press("Enter");

    await expect(menu.getByRole("checkbox", { name: "Print night", exact: true })).toBeChecked();
    await expect(field).toHaveValue("");
    await expect(field).toBeFocused();
    await expect.poll(async () => {
        const found = await page.request.get(`/api/v1/accounts/${account.id}/lists`, {
            headers: { Authorization: `Bearer ${token}` },
        });

        return (await found.json() as { title: string }[]).map((list) => list.title);
    }).toEqual(["Print night"]);
    await page.goto("/");
    await switcher(page).click();
    await expect(timelineMenu(page).getByRole("menuitemradio", { name: "Print night" }))
        .toBeVisible();
});

test.describe("while the relationship is fetched", () => {
    // The failed fetch.
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    test("muting and blocking are off, and a failed fetch says so and turns them on again", async ({ page, browser }) => {
        const author = await member(browser, "author");
        const text = newText("slow");
        const { id } = await post(author.page, author.token, text);
        await logIn(page, newUsername("viewer"));
        const relationships = "**/api/v1/accounts/relationships*";
        let release = () => {};
        const released = new Promise<void>((resolve) => (release = resolve));
        await page.route(relationships, async (route) => {
            await released;
            await route.fulfill({ status: 500, json: { error: "No" } });
        });
        await page.goto(`/@${author.username}/${id}`);

        const menu = await openMenu(postWith(page, text));
        const off = ["Follow", "Mute…", "Block…"].map((name) => item(menu, name));
        for (const entry of off) await expect(entry).toHaveAttribute("aria-disabled", "true");
        // Playwright would wait for an `aria-disabled` button to be enabled.
        await item(menu, "Mute…").click({ force: true });
        await expect(item(menu, "Mute")).toHaveCount(0);
        await expect(menu).toBeVisible();
        release();

        await expect(toast(
            page,
            `Couldn’t load your relationship with @${author.username}.`,
        )).toBeVisible();
        await expect(item(menu, "Mute…")).not.toHaveAttribute("aria-disabled");
        await expect(item(menu, "Block…")).not.toHaveAttribute("aria-disabled");
        await expect(item(menu, "Follow")).toHaveAttribute("aria-disabled", "true");

        // Confirming fetches again.
        await page.unroute(relationships);
        await item(menu, "Mute…").click();
        await item(menu, "Mute").click();
        await expect(toast(page, `Muted @${author.username}.`)).toBeVisible();
    });
});

test("a mute is undone from its toast by keyboard, which leaves focus in the page", async ({ page, browser }) => {
    const author = await member(browser, "author");
    const text = newText("unmuted");
    const { id } = await post(author.page, author.token, text);
    await logIn(page, newUsername("viewer"));
    await page.goto(`/@${author.username}/${id}`);
    const target = postWith(page, text);
    const menu = await openMenu(target);
    // `press` doesn't wait for an item that is disabled until the relationship loads.
    await expect(item(menu, "Mute…")).toBeEnabled();
    await item(menu, "Mute…").press("Enter");
    await item(menu, "Mute").press("Enter");
    await expect(toast(page, `Muted @${author.username}.`)).toBeVisible();

    const undo = page.locator(".toasts__item").getByRole("button", { name: "Undo" });
    await expect(async () => {
        await page.keyboard.press("Tab");
        await expect(undo).toBeFocused({ timeout: 100 });
    }).toPass();
    await page.keyboard.press("Enter");

    await expect(toast(page, `Unmuted @${author.username}.`)).toBeVisible();
    await expect(undo).toHaveCount(0);
    await expect(page.locator("body")).not.toBeFocused();
    await expect(item(await openMenu(target), "Mute…")).toBeVisible();
});

test("a confirmed mute takes the author's posts off Home, which loads older ones, and their profile keeps them", async ({ page, browser }) => {
    const author = await member(browser, "author");
    await logIn(page, newUsername("viewer"));
    const token = await tokenOf(page);
    await followAs(page, token, author.username);
    // Away from Home, so these posts aren't streamed into it.
    await page.goto("about:blank");
    const older = newText("older");
    await post(author.page, token, older);
    // With the last one, a full first page, so Home has to ask for more once they are gone.
    for (let i = 0; i < 19; i++) await post(author.page, author.token, newText(`filler ${i}`));
    const text = newText("muted");
    await post(author.page, author.token, text);
    await page.goto("/");
    await expect(postWith(page, text)).toBeVisible();
    await expect(postWith(page, older)).toHaveCount(0);

    let menu = await openMenu(postWith(page, text));
    await item(menu, "Mute…").click();
    await item(menu, "Cancel").click();
    await expect(item(menu, "Mute…")).toBeFocused();
    await item(menu, "Mute…").click();
    await item(menu, "Mute").click();

    await expect(toast(page, `Muted @${author.username}.`)).toBeVisible();
    await expect(postWith(page, older)).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(1);

    await page.goto(`/@${author.username}`);
    await expect(postWith(page, text)).toBeVisible();
    menu = await openMenu(postWith(page, text));
    await expect(item(menu, "Unmute")).toBeVisible();
});

test("a confirmed block empties Home, which says so, and the author's profile keeps the posts", async ({ page, browser }) => {
    const author = await member(browser, "author");
    await logIn(page, newUsername("viewer"));
    await followAs(page, await tokenOf(page), author.username);
    const text = newText("blocked");
    await post(author.page, author.token, text);
    await page.goto("/");

    const menu = await openMenu(postWith(page, text));
    await item(menu, "Block…").click();
    await item(menu, "Cancel").click();
    await expect(item(menu, "Block…")).toBeFocused();
    await item(menu, "Block…").click();
    await item(menu, "Block").click();

    await expect(toast(page, `Blocked @${author.username}.`)).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(0);
    await expect(page.getByText("Nothing here yet")).toBeVisible();

    await page.goto(`/@${author.username}`);
    await expect(postWith(page, text)).toBeVisible();
});

test.describe("deleting from a list", () => {
    // The refused delete.
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    test("works by keyboard, keeps a refused post and leaves focus in the page", async ({ page }) => {
        await logIn(page, newUsername("delete"));
        const token = await tokenOf(page);
        const kept = newText("kept");
        const text = newText("doomed");
        await post(page, token, kept);
        await post(page, token, text);
        await page.goto("/");
        const target = postWith(page, text);
        const menu = postMenu(page);
        const ask = async () => {
            // It takes focus a frame after it shows.
            await expect(items(menu).first()).toBeFocused();
            await item(menu, "Delete…").focus();
            await page.keyboard.press("Enter");
            await expect(item(menu, "Cancel")).toBeFocused();
        };
        const confirm = async () => {
            await opener(target).focus();
            await page.keyboard.press("Enter");
            await ask();
            await page.keyboard.press("Tab");
            await expect(item(menu, "Delete")).toBeFocused();
            await page.keyboard.press("Enter");
        };

        await opener(target).focus();
        await page.keyboard.press("Enter");
        await expect(menu).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(menu).toBeHidden();
        await expect(opener(target)).toBeFocused();

        await page.keyboard.press("Enter");
        await ask();
        await page.keyboard.press("Enter");
        await expect(item(menu, "Delete…")).toBeFocused();
        await page.keyboard.press("Escape");

        await page.route(
            "**/api/v1/statuses/*",
            (route) =>
                route.request().method() === "DELETE"
                    ? route.fulfill({ status: 500, json: { error: "No" } })
                    : route.continue(),
        );
        await confirm();
        await expect(toast(page, "Couldn’t delete the post.")).toBeVisible();
        await expect(target).toBeVisible();

        await page.unroute("**/api/v1/statuses/*");
        await confirm();

        await expect(toast(page, "Post deleted.")).toBeVisible();
        await expect(target).toHaveCount(0);
        await expect(postWith(page, kept)).toBeVisible();
        expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true);
    });
});

test("deleting from a post's own page goes back, or to Home when the page was opened directly", async ({ page, context }) => {
    const username = newUsername("leave");
    await logIn(page, username);
    const token = await tokenOf(page);
    const visited = newText("visited");
    const linked = newText("linked");
    await post(page, token, visited);
    const { id } = await post(page, token, linked);
    const remove = async (on: Page, text: string) => {
        const menu = await openMenu(postWith(on, text));
        await item(menu, "Delete…").click();
        await item(menu, "Delete").click();
        await expect(toast(on, "Post deleted.")).toBeVisible();
    };

    await page.goto(`/@${username}`);
    await postWith(page, visited).locator(".status-html").click();
    await expect(page).toHaveURL(new RegExp(`/@${username}/[^/]+$`));
    await remove(page, visited);

    await expect(page).toHaveURL(`/@${username}`);
    await expect(postWith(page, linked)).toBeVisible();
    await expect(postWith(page, visited)).toHaveCount(0);

    // A new tab has no history of the app's.
    const direct = await context.newPage();
    await direct.goto(`/@${username}/${id}`);
    await remove(direct, linked);

    await expect(direct).toHaveURL("/");
});
