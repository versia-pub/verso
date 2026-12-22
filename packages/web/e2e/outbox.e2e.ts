import type { Locator, Page, Route } from "@playwright/test";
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
import { forgetLaunch } from "./launch-fixtures.ts";

// The browser's line for each request these tests fail.
test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

const newText = (prefix: string): string => `${prefix} ${crypto.randomUUID().slice(0, 8)}`;

/** Logs in as a new user on a desktop-sized window. */
const start = async (page: Page, prefix: string): Promise<string> => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const username = newUsername(prefix);
    await logIn(page, username);

    return username;
};

const rows = (page: Page, text: string): Locator =>
    page.getByRole("main").getByRole("article").filter({ hasText: text });

const newPost = (page: Page): Locator =>
    page.getByRole("button", { name: "New post" }).filter({ visible: true }).first();

/** Opens the composer for a new post, types `text` and returns its dialog. */
const write = async (page: Page, text: string): Promise<Locator> => {
    await newPost(page).click();
    const composer = page.getByRole("dialog", { name: "New post" });
    await composer.getByRole("textbox", { name: "Write a post" }).fill(text);

    return composer;
};

const submit = async (composer: Locator, button = "Post"): Promise<void> => {
    await composer.getByRole("button", { name: button, exact: true }).click();
    await expect(composer).toBeHidden();
};

/** Answers each new post with what `answer` does, and returns the keys they were sent with. */
const onPost = async (page: Page, answer: (route: Route, nth: number) => Promise<void>) => {
    const keys: string[] = [];
    await page.route((url) => url.pathname === "/api/v1/statuses", async (route) => {
        if (route.request().method() !== "POST") return await route.fallback();

        keys.push(await route.request().headerValue("idempotency-key") ?? "");
        await answer(route, keys.length);
    });

    return keys;
};

const gate = () => {
    let open = () => {};
    const opened = new Promise<void>((resolve) => (open = resolve));

    return { open, opened };
};

const holdPosts = async (page: Page): Promise<() => void> => {
    const { open, opened } = gate();
    await onPost(page, async (route) => {
        await opened;
        await route.fallback();
    });

    return open;
};

const down = (route: Route): Promise<void> =>
    route.fulfill({ status: 500, json: { error: "Down for maintenance" } });

/** The viewport box of `locator` once every animation that ends has ended. */
const box = async (locator: Locator) => {
    await locator.page().evaluate(() =>
        Promise.allSettled(
            document.getAnimations()
                .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
                .map((animation) => animation.finished),
        )
    );
    const rect = await locator.boundingBox();
    expect(rect).not.toBeNull();

    return rect ?? { x: 0, y: 0, width: 0, height: 0 };
};

const focusedTag = (page: Page): Promise<string> =>
    page.evaluate(() => document.activeElement?.tagName ?? "BODY");

/** Expects Drafts to list just the draft with `text`. */
const expectDraft = async (page: Page, text: string): Promise<void> => {
    await newPost(page).click();
    const composer = page.getByRole("dialog", { name: "New post" });
    await composer.getByRole("button", { name: "Drafts, 1" }).click();

    await expect(composer.getByRole("button", { name: new RegExp(text) }).first()).toBeVisible();
};

test("a held post shows at the top of Home, and the real one takes its place without moving anything", async ({ page }) => {
    await start(page, "held");
    const older = newText("older");
    await post(page, await tokenOf(page), older);
    await page.reload();
    await expect(rows(page, older)).toBeVisible();
    const release = await holdPosts(page);
    const text = newText("held");

    await submit(await write(page, text));

    const row = page.getByRole("main").getByRole("article").first();
    await expect(row).toContainText(text);
    await expect(row.getByText("Posting…")).toBeVisible();
    await expect(row.getByRole("button")).toHaveCount(0);
    const pending = await box(row);
    const below = await box(rows(page, older));

    release();

    await expect(page.getByRole("main").getByText("Posting…")).toBeHidden();
    await expect(rows(page, text)).toHaveCount(1);
    await expect(rows(page, text).getByRole("button", { name: /^Reply to/ })).toBeVisible();
    expect((await box(rows(page, text))).height).toBe(pending.height);
    expect((await box(rows(page, older))).y).toBe(below.y);
});

test("focus on a held post's author moves to the list when the post is real", async ({ page }) => {
    await start(page, "heldfocus");
    const release = await holdPosts(page);
    const text = newText("focused");
    await submit(await write(page, text));
    const row = rows(page, text);
    await expect(row.getByText("Posting…")).toBeVisible();
    await row.getByRole("link").first().focus();

    release();

    await expect(row.getByRole("button", { name: /^Reply to/ })).toBeVisible();
    await expect.poll(() => focusedTag(page)).toBe("OL");
});

test("Home loads its newest posts after a post made before it was opened", async ({ page }) => {
    const username = await start(page, "homelater");
    await page.goto(`/@${username}`);
    const text = newText("early");
    await submit(await write(page, text));
    await expect(page.getByRole("main").getByText("Posting…")).toBeHidden();
    await expect(rows(page, text)).toHaveCount(1);
    const newest = page.waitForRequest((request) => {
        const url = new URL(request.url());

        return url.pathname === "/api/v1/timelines/home" && !url.searchParams.has("max_id");
    });

    await page.getByRole("link", { name: "Home", exact: true }).filter({ visible: true }).first()
        .click();

    await newest;
    await expect(rows(page, text)).toHaveCount(1);
});

test("a post on an empty Home shows its row", async ({ page }) => {
    await start(page, "empty");
    const empty = page.getByText("Nothing here yet.");
    await expect(empty).toBeVisible();
    const release = await holdPosts(page);
    const text = newText("first");

    await submit(await write(page, text));

    await expect(rows(page, text).getByText("Posting…")).toBeVisible();
    await expect(empty).toBeHidden();

    release();

    await expect(rows(page, text).getByRole("button", { name: /^Reply to/ })).toBeVisible();
});

test("a post on a Home that failed to load shows its row", async ({ page }) => {
    await start(page, "unloaded");
    // A saved Home would stand in for the failed load.
    await forgetLaunch(page);
    await page.route("**/api/v1/timelines/home*", down);
    await page.goto("/");
    await expect(page.getByText("Couldn't load posts.")).toBeVisible();
    await holdPosts(page);
    const text = newText("anyway");

    await submit(await write(page, text));

    await expect(rows(page, text).getByText("Posting…")).toBeVisible();
    await expect(page.getByText("Couldn't load posts.")).toBeVisible();
});

test("a failed post says why, and Retry sends it again with the same key and keeps focus near", async ({ page }) => {
    await start(page, "retry");
    const second = gate();
    const keys = await onPost(page, async (route, nth) => {
        if (nth === 1) return await down(route);

        await second.opened;
        await route.fallback();
    });
    const text = newText("retried");

    await submit(await write(page, text));

    const row = rows(page, text);
    await expect(row.getByText("Couldn't post: Down for maintenance")).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: "Couldn't post." })).toBeVisible();

    await row.getByRole("button", { name: "Retry" }).press("Enter");

    await expect(row.getByText("Posting…")).toBeVisible();
    await expect(row.locator(":focus")).toHaveText("Posting…");

    second.open();

    await expect(row.getByRole("button", { name: /^Reply to/ })).toBeVisible();
    await expect(row).toHaveCount(1);
    expect(await focusedTag(page)).toBe("OL");
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
});

test("a post the server took, whose answer was lost, isn't posted twice by Retry", async ({ page }) => {
    await start(page, "lost");
    const token = await tokenOf(page);
    const keys = await onPost(page, async (route, nth) => {
        if (nth > 1) return await route.fallback();

        await route.fetch();
        await route.abort();
    });
    const text = newText("lost");
    await submit(await write(page, text));
    const failed = rows(page, text).filter({ hasText: "Couldn't post: can't reach the server" });
    await expect(failed).toBeVisible();

    await failed.getByRole("button", { name: "Retry" }).click();

    await expect(rows(page, text).getByRole("button", { name: /^Reply to/ })).toBeVisible();
    await expect(page.getByRole("main").getByText("Posting…")).toBeHidden();
    await expect(rows(page, text)).toHaveCount(1);
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
    const headers = { Authorization: `Bearer ${token}` };
    const me = await (await page.request.get("/api/v1/accounts/verify_credentials", { headers }))
        .json();
    const posted = await page.request.get(`/api/v1/accounts/${me.id}/statuses`, { headers });
    expect(await posted.json()).toHaveLength(1);
});

test("Edit opens the composer on the failed post, and posting it leaves no draft", async ({ page }) => {
    await start(page, "edit");
    await onPost(page, (route, nth) => nth === 1 ? down(route) : route.fallback());
    const text = newText("edited");
    await submit(await write(page, text));
    const row = rows(page, text);

    await row.getByRole("button", { name: "Edit" }).click();

    const composer = page.getByRole("dialog", { name: "New post" });
    await expect(composer.getByRole("textbox", { name: "Write a post" })).toHaveText(text);
    await expect(row).toHaveCount(0);

    await submit(composer);

    await expect(row.getByRole("button", { name: /^Reply to/ })).toBeVisible();
    await expect(row).toHaveCount(1);
    await newPost(page).click();
    await expect(composer).toBeVisible();
    await expect(composer.getByRole("button", { name: /^Drafts/ })).toHaveCount(0);
});

test("closing the composer that Edit opened puts focus on the main content", async ({ page }) => {
    await start(page, "editclose");
    await onPost(page, down);
    const text = newText("closed");
    await submit(await write(page, text));
    await rows(page, text).getByRole("button", { name: "Edit" }).press("Enter");
    const composer = page.getByRole("dialog", { name: "New post" });
    await expect(composer.getByRole("textbox", { name: "Write a post" })).toBeFocused();

    await composer.getByRole("button", { name: "Close" }).press("Enter");

    await expect(composer).toBeHidden();
    await expect(page.getByRole("main")).toBeFocused();
});

test("Dismiss removes the row, moves focus to the list and leaves the post in Drafts", async ({ page }) => {
    await start(page, "dismiss");
    const older = newText("older");
    await post(page, await tokenOf(page), older);
    await page.reload();
    await onPost(page, down);
    const text = newText("dismissed");
    await submit(await write(page, text));

    await rows(page, text).getByRole("button", { name: "Dismiss" }).press("Enter");

    await expect(rows(page, text)).toHaveCount(0);
    await expect(rows(page, older)).toBeVisible();
    await expect.poll(() => focusedTag(page)).toBe("OL");
    await expectDraft(page, text);
});

test("Dismiss on the only row of an empty Home moves focus to the main content", async ({ page }) => {
    await start(page, "dismisslast");
    await onPost(page, down);
    const text = newText("only");
    await submit(await write(page, text));

    await rows(page, text).getByRole("button", { name: "Dismiss" }).press("Enter");

    await expect(page.getByText("Nothing here yet.")).toBeVisible();
    await expect(page.getByRole("main")).toBeFocused();
});

/** Opens the thread of a new post of `username` and writes a reply to it, without sending it. */
const writeReply = async (page: Page, username: string, reply: string): Promise<Locator> => {
    const original = await post(page, await tokenOf(page), newText("original"));
    await page.goto(`/@${username}/${original.id}`);
    await expect(page.getByText("Thread loaded")).toBeAttached();
    await page.getByRole("main").getByRole("button", { name: /^Reply to/ }).click();
    const composer = page.getByRole("dialog", { name: "Reply" });
    const editor = composer.getByRole("textbox", { name: "Write a post" });
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type(reply);

    return composer;
};

test("a reply shows as pending in its open thread until it is real, and never leaves it", async ({ page }) => {
    const username = await start(page, "reply");
    const reply = newText("answer");
    const composer = await writeReply(page, username, reply);
    const release = await holdPosts(page);
    const reload = gate();
    await page.route("**/api/v1/statuses/*/context", async (route) => {
        await reload.opened;
        await route.fallback();
    });

    await submit(composer);

    const row = rows(page, reply);
    await expect(row.getByText("Posting…")).toBeVisible();
    await expect(row.getByRole("button")).toHaveCount(0);
    const pending = await box(row);
    // How many rows hold the reply after each change from now on.
    await page.evaluate((reply) => {
        const counts: number[] = [];
        Object.assign(globalThis, { counts });
        const count = () =>
            counts.push(
                [...document.querySelectorAll("main article")]
                    .filter((article) => article.textContent?.includes(reply)).length,
            );
        new MutationObserver(count).observe(document.body, { childList: true, subtree: true });
    }, reply);

    release();

    // The thread's reload is still held.
    await expect(row.getByRole("button", { name: /^Reply to/ })).toBeVisible();
    expect((await box(row)).height).toBe(pending.height);

    // It shows once the reload is.
    const other = newText("other");
    await post(page, await tokenOf(page), other, {
        in_reply_to_id: new URL(page.url()).pathname.split("/").at(-1),
    });
    reload.open();
    await expect(rows(page, other)).toBeVisible();

    await expect(row).toHaveCount(1);
    const counts = await page.evaluate(() =>
        (globalThis as unknown as { counts: number[] }).counts
    );
    expect(counts.length).toBeGreaterThan(0);
    expect(new Set(counts)).toEqual(new Set([1]));
});

test("a failed reply in a thread can be dismissed, which leaves focus on its list", async ({ page }) => {
    const username = await start(page, "replyfail");
    const reply = newText("refused");
    const composer = await writeReply(page, username, reply);
    await onPost(page, down);
    await submit(composer);
    const row = rows(page, reply);
    await expect(row.getByText("Couldn't post: Down for maintenance")).toBeVisible();

    await row.getByRole("button", { name: "Dismiss" }).press("Enter");

    await expect(row).toHaveCount(0);
    await expect(page.getByRole("list", { name: "This post and its replies" })).toBeFocused();
});

test("on a phone, the error for a failed reply leaves the reply's buttons uncovered", async ({ page }) => {
    const username = await start(page, "phonefail");
    await page.setViewportSize({ width: 320, height: 844 });
    const reply = newText("small");
    const composer = await writeReply(page, username, reply);
    await onPost(page, down);
    await submit(composer);
    await expect(page.getByRole("alert").filter({ hasText: "Couldn't post." })).toBeVisible();

    const row = rows(page, reply);
    const toast = await box(page.getByRole("alert").getByText("Couldn't post."));

    expect(toast.y).toBeLessThan((await box(row)).y);
    for (const name of ["Retry", "Edit", "Dismiss"]) {
        await row.getByRole("button", { name }).click({ trial: true });
    }
});

/** Sets the open composer to post tomorrow. */
const scheduleTomorrow = async (page: Page, composer: Locator): Promise<void> => {
    const tomorrow = await page.evaluate(() => {
        const date = new Date(Date.now() + 86_400_000);
        const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);

        return local.toISOString().slice(0, 16);
    });
    await composer.getByRole("button", { name: "More options" }).click();
    await page.getByLabel("Schedule for").fill(tomorrow);
    await page.keyboard.press("Escape");
};

test("a scheduled post has no row, and a message says it was scheduled", async ({ page }) => {
    await start(page, "scheduled");
    const text = newText("later");
    const composer = await write(page, text);
    await scheduleTomorrow(page, composer);

    await submit(composer, "Schedule");

    await expect(page.getByRole("status").filter({ hasText: "Scheduled your post." }))
        .toBeVisible();
    await expect(rows(page, text)).toHaveCount(0);
});

test("a scheduled post that fails says so and is in Drafts", async ({ page }) => {
    await start(page, "unscheduled");
    await onPost(page, down);
    const text = newText("notlater");
    const composer = await write(page, text);
    await scheduleTomorrow(page, composer);

    await submit(composer, "Schedule");

    await expect(
        page.getByRole("alert").filter({
            hasText: "Couldn't schedule your post: Down for maintenance. It's in Drafts.",
        }),
    ).toBeVisible();
    await expect(rows(page, text)).toHaveCount(0);
    await expectDraft(page, text);
});

test("a post from another account shows under its name once that account is current", async ({ page }) => {
    const first = await start(page, "owner");
    const named = await page.request.patch("/api/v1/accounts/update_credentials", {
        headers: { Authorization: `Bearer ${await tokenOf(page)}` },
        data: { display_name: "Named Owner" },
    });
    expect(named.ok()).toBe(true);
    const second = newUsername("guest");
    await accountMenu(page, first).click();
    await page.getByRole("menuitem", { name: "Add account" }).click();
    await finishLogin(page, second);
    const release = await holdPosts(page);
    const text = newText("borrowed");
    const composer = await write(page, text);
    await composer.getByRole("button", { name: `Posting as @${second}, change account` }).click();
    await page.getByRole("menuitemradio", { name: `@${first}` }).click();
    await submit(composer);
    await expect(rows(page, text)).toHaveCount(0);

    await accountMenu(page, second).click();
    await page.getByRole("menuitem", { name: `Switch to @${first}` }).click();

    const row = rows(page, text);
    await expect(row.getByText("Posting…")).toBeVisible();
    await expect(row.getByRole("link", { name: "Named Owner" })).toBeVisible();

    release();

    await expect(row.getByRole("button", { name: /^Reply to/ })).toBeVisible();
    await expect(row).toHaveCount(1);
});
