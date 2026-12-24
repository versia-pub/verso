import type { Locator, Page } from "@playwright/test";
import { openComposer, start } from "./composer-fixtures.ts";
import { expect, logIn, newText, newUsername, post, test, tokenOf } from "./fixtures.ts";
import { item, openMenu, postWith } from "./post-menu-fixtures.ts";

const quoteButton = (post: Locator): Locator =>
    post.getByRole("button", { name: /^Quote post by / });

const replyButton = (post: Locator): Locator => post.getByRole("button", { name: /^Reply to / });

const field = (composer: Locator): Locator =>
    composer.getByRole("textbox", { name: "Write a post" });

const card = (composer: Locator): Locator => composer.locator(".status-quote");

/** Presses Quote on the post with `text`, and returns the composer. */
const quote = async (page: Page, text: string): Promise<Locator> => {
    await quoteButton(postWith(page, text)).click();
    const composer = page.getByRole("dialog", { name: "Quote" });
    await expect(field(composer)).toBeFocused();

    return composer;
};

test("Quote opens the composer on the post's card, and posting it quotes the post", async ({ page }) => {
    await start(page, "quote");
    const text = newText("quoted");
    const { id } = await post(page, await tokenOf(page), text);
    await page.reload();

    const composer = await quote(page, text);
    await expect(card(composer)).toContainText(text);
    await expect(composer.getByText(`: ${text}`)).toHaveCount(1);
    // Its link covers the card, and following it would leave the draft behind.
    await card(composer).click({ force: true });
    await expect(composer).toBeVisible();
    await expect(page).toHaveURL(/\/$/);

    await field(composer).focus();
    const comment = newText("comment");
    await page.keyboard.type(comment);
    const answered = page.waitForResponse((response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === "/api/v1/statuses"
    );
    await composer.getByRole("button", { name: "Post", exact: true }).click();
    const posted = await (await answered).json();

    expect(posted.quote.quoted_status.id).toBe(id);
    expect(posted.in_reply_to_id).toBeNull();
    await expect(postWith(page, comment).locator(".status-quote")).toContainText(text);
});

test("a quote starts no wider than the post it quotes", async ({ page }) => {
    await start(page, "narrow");
    const text = newText("followers");
    await post(page, await tokenOf(page), text, { visibility: "private" });
    await page.reload();

    const composer = await quote(page, text);

    await expect(composer.getByRole("button", { name: "Visibility: Followers only" }))
        .toBeVisible();
});

test("there is no Quote on a post that can't be quoted, or for a visitor", async ({ page, browser }) => {
    const author = await browser.newPage();
    await logIn(author, newUsername("author"));
    const token = await tokenOf(author);
    const [open, closed] = [newText("open"), newText("closed")];
    const { id, account } = await post(author, token, open);

    await page.goto(`/@${account.acct}/${id}`);
    await expect(replyButton(postWith(page, open))).toBeVisible();
    await expect(quoteButton(postWith(page, open))).toHaveCount(0);

    await start(page, "reader");
    const followed = await page.request.post(`/api/v1/accounts/${account.id}/follow`, {
        headers: { Authorization: `Bearer ${await tokenOf(page)}` },
    });
    expect(followed.ok()).toBe(true);
    await post(author, token, closed, { visibility: "private" });
    await author.close();
    await page.goto(`/@${account.acct}`);

    await expect(quoteButton(postWith(page, open))).toBeVisible();
    await expect(replyButton(postWith(page, closed))).toBeVisible();
    await expect(quoteButton(postWith(page, closed))).toHaveCount(0);
});

test("editing a quote shows the post it quotes", async ({ page }) => {
    await start(page, "editing");
    const token = await tokenOf(page);
    const [quoted, text] = [newText("quoted"), newText("comment")];
    const { id } = await post(page, token, quoted);
    await post(page, token, text, { quoted_status_id: id });
    await page.reload();

    await item(await openMenu(postWith(page, text)), "Edit").click();

    await expect(card(page.getByRole("dialog", { name: "Edit post" }))).toContainText(quoted);
});

test("editing a quote of a muted account says so and doesn't show its post", async ({ page, browser }) => {
    const author = await browser.newPage();
    await logIn(author, newUsername("muted"));
    const [quoted, text] = [newText("quoted"), newText("comment")];
    const { id, account } = await post(author, await tokenOf(author), quoted);
    await author.close();
    await start(page, "muting");
    const token = await tokenOf(page);
    await post(page, token, text, { quoted_status_id: id });
    const muted = await page.request.post(`/api/v1/accounts/${account.id}/mute`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    expect(muted.ok()).toBe(true);
    await page.reload();

    await item(await openMenu(postWith(page, text)), "Edit").click();

    const composer = page.getByRole("dialog", { name: "Edit post" });
    await expect(composer.getByText("This quotes an account you muted.")).toBeVisible();
    await expect(composer.getByText(quoted)).toHaveCount(0);
});

test.describe("when the quoted post is gone", () => {
    // The composer asks for the post when the draft opens.
    test.use({ ignoredConsoleErrors: [/status of 404/] });

    test("a kept quote says so", async ({ page }) => {
        await start(page, "gone");
        const token = await tokenOf(page);
        const [text, comment] = [newText("quoted"), newText("comment")];
        const { id } = await post(page, token, text);
        await page.reload();
        const first = await quote(page, text);
        await page.keyboard.type(comment);
        await first.getByRole("button", { name: "Close" }).click();
        await expect(first).toBeHidden();

        const deleted = await page.request.delete(`/api/v1/statuses/${id}`, {
            headers: { Authorization: `Bearer ${token}` },
        });
        expect(deleted.ok()).toBe(true);
        const composer = await openComposer(page);
        await composer.getByRole("button", { name: "Drafts, 1" }).click();
        await composer.getByRole("button", { name: new RegExp(`^Quote ${comment}`) }).click();

        const kept = page.getByRole("dialog", { name: "Quote" });
        await expect(field(kept)).toHaveText(comment);
        await expect(kept.getByText("Quoting a post that's no longer available")).toBeVisible();
        await expect(card(kept)).toHaveCount(0);
    });
});
