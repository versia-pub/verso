import type { Page } from "@playwright/test";
import { expect, logIn, newUsername, post, test, tokenOf } from "./fixtures.ts";
import { scrollPageTo, scrollTop } from "./page-scroll.ts";
import { item, openMenu, postWith, toast } from "./post-menu-fixtures.ts";
import { member } from "./profile-fixtures.ts";

const bookmark = async (page: Page, token: string, id: string): Promise<void> => {
    const response = await page.request.post(`/api/v1/statuses/${id}/bookmark`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.ok()).toBe(true);
};

/** Logs in with a post for each of `texts`, posted in that order. */
const withPosts = async (page: Page, texts: readonly string[]) => {
    await logIn(page, newUsername("marks"));
    const token = await tokenOf(page);
    const ids: string[] = [];
    for (const text of texts) ids.push((await post(page, token, text)).id);

    return { token, ids };
};

const navTo = (page: Page, name: "Home" | "Bookmarks") =>
    page.getByRole("banner").getByRole("link", { name, exact: true }).click();

const posts = (page: Page) => page.getByRole("main").getByRole("article");

const bookmarkButton = (page: Page, text: string) =>
    posts(page).filter({ hasText: text }).getByRole("button", { name: /^Bookmark post by/ });

test("lists the latest bookmarked first, not the latest posted", async ({ page }) => {
    const { token, ids: [older, newer] } = await withPosts(page, ["older post", "newer post"]);
    await bookmark(page, token, newer);
    await bookmark(page, token, older);

    await page.goto("/bookmarks");

    await expect(posts(page)).toHaveText([/older post/, /newer post/]);
});

test("loads older bookmarks while scrolling, each once", async ({ page }) => {
    const texts = Array.from({ length: 25 }, (_, i) => `marked ${i + 10}`);
    const { token, ids } = await withPosts(page, texts);
    for (const id of ids) await bookmark(page, token, id);
    const seen = new Set<string>();

    await page.goto("/bookmarks");

    // Only the rows near the view have their content, so they are gathered while scrolling.
    await expect.poll(async () => {
        for (const text of await posts(page).allInnerTexts()) {
            const found = text.match(/marked \d+/);
            if (found) seen.add(found[0]);
        }
        await scrollPageTo(page, await scrollTop(page) + 600);

        return seen.size;
    }, { timeout: 20_000 }).toBe(texts.length);
    await expect(page.locator(".timeline__item")).toHaveCount(texts.length);
});

test("an unbookmarked post stays until the page is opened again", async ({ page }) => {
    const { token, ids } = await withPosts(page, ["kept post", "dropped post"]);
    for (const id of ids) await bookmark(page, token, id);
    await page.goto("/bookmarks");
    const button = bookmarkButton(page, "dropped post");
    await expect(button).toHaveAttribute("aria-pressed", "true");

    await button.click();

    await expect(button).toHaveAttribute("aria-pressed", "false");
    await expect(posts(page)).toHaveCount(2);

    await posts(page).filter({ hasText: "dropped post" }).getByText("dropped post").click();
    await expect(page).toHaveURL(new RegExp(`/${ids[1]}$`));
    await page.goBack();

    await expect(page).toHaveURL(/\/bookmarks$/);
    await expect(posts(page)).toHaveText([/dropped post/, /kept post/]);
    await expect(button).toHaveAttribute("aria-pressed", "false");

    await navTo(page, "Home");
    await expect(page).toHaveURL(/\/$/);
    await navTo(page, "Bookmarks");

    await expect(posts(page)).toHaveText([/kept post/]);
});

test("a refresh takes an unbookmarked post out", async ({ page }) => {
    const { token, ids } = await withPosts(page, ["kept post", "dropped post"]);
    for (const id of ids) await bookmark(page, token, id);
    await page.goto("/bookmarks");
    const button = bookmarkButton(page, "dropped post");
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "false");

    await navTo(page, "Bookmarks");

    await expect(posts(page)).toHaveText([/kept post/]);
});

test("a post stays when its author is muted", async ({ page, browser }) => {
    const author = await member(browser, "author");
    const { id } = await post(author.page, author.token, "muted but marked");
    await author.page.context().close();
    await logIn(page, newUsername("marks"));
    await bookmark(page, await tokenOf(page), id);
    await page.goto("/bookmarks");

    const menu = await openMenu(postWith(page, "muted but marked"));
    await item(menu, "Mute…").click();
    await item(menu, "Mute").click();

    await expect(toast(page, `Muted @${author.username}.`)).toBeVisible();
    await expect(posts(page)).toHaveText([/muted but marked/]);
});

test("a post bookmarked again moves back to the top", async ({ page }) => {
    const { token, ids } = await withPosts(page, ["first mark", "second mark"]);
    for (const id of ids) await bookmark(page, token, id);
    await page.goto("/bookmarks");
    await expect(posts(page)).toHaveText([/second mark/, /first mark/]);
    await navTo(page, "Home");
    const button = bookmarkButton(page, "first mark");
    for (const pressed of ["false", "true"]) {
        const answered = page.waitForResponse(/\/(un)?bookmark$/);
        await button.click();
        await answered;
        await expect(button).toHaveAttribute("aria-pressed", pressed);
    }

    await navTo(page, "Bookmarks");

    await expect(posts(page)).toHaveText([/first mark/, /second mark/]);
});

test("a post bookmarked since the last visit shows on top", async ({ page }) => {
    const { token, ids: [first] } = await withPosts(page, ["first mark", "second mark"]);
    await bookmark(page, token, first);
    await page.goto("/bookmarks");
    await expect(posts(page)).toHaveText([/first mark/]);
    await navTo(page, "Home");
    const button = bookmarkButton(page, "second mark");
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");

    await navTo(page, "Bookmarks");

    await expect(posts(page)).toHaveText([/second mark/, /first mark/]);
});

test("says so when there are no bookmarks", async ({ page }) => {
    await logIn(page, newUsername("marks"));

    await page.goto("/bookmarks");

    await expect(page.getByRole("main").getByText("No bookmarks yet", { exact: true }))
        .toBeVisible();
});

test("asks a visitor to log in, without asking for bookmarks", async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (request) => {
        if (request.url().includes("/api/v1/bookmarks")) asked.push(request.url());
    });

    await page.goto("/bookmarks");

    await expect(page.getByRole("main").getByText("Log in to see your bookmarks")).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(asked).toEqual([]);
});
