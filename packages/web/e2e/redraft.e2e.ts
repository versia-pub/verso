import type { Locator, Page } from "@playwright/test";
import { start } from "./composer-fixtures.ts";
import { expect, newText, post, test, tokenOf } from "./fixtures.ts";
import { uploadRed } from "./media-fixtures.ts";
import { item, openMenu, postMenu, postWith, toast } from "./post-menu-fixtures.ts";

/** Asks to delete and redraft the post with `text`, and confirms. */
const redraft = async (page: Page, text: string): Promise<void> => {
    const menu = await openMenu(postWith(page, text));
    await item(menu, "Delete and redraft…").click();
    await item(postMenu(page), "Delete and redraft").click();
};

const field = (composer: Locator): Locator =>
    composer.getByRole("textbox", { name: "Write a post" });

test("a redraft deletes the post and keeps its media, reply and quote for the new one", async ({ page }) => {
    await start(page, "redraft");
    const token = await tokenOf(page);
    const parent = await post(page, token, newText("parent"));
    const quoted = await post(page, token, newText("quoted"));
    const text = newText("again");
    const old = await post(page, token, text, {
        visibility: "unlisted",
        in_reply_to_id: parent.id,
        quoted_status_id: quoted.id,
        media_ids: [await uploadRed(page, token)],
    });
    await page.goto(`/@${old.account.acct}/${parent.id}`);

    await redraft(page, text);
    const composer = page.getByRole("dialog", { name: "Reply" });
    await expect(field(composer)).toHaveText(text);
    await expect(composer.getByRole("button", { name: /^Image 1/ })).toBeVisible();
    await expect(postWith(page, text)).toHaveCount(0);
    expect((await page.request.get(`/api/v1/statuses/${old.id}`)).status()).toBe(404);

    const answered = page.waitForResponse((response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === "/api/v1/statuses"
    );
    await composer.getByRole("button", { name: "Post", exact: true }).click();
    const posted = await (await answered).json();

    expect(posted.in_reply_to_id).toBe(parent.id);
    expect(posted.quote.quoted_status.id).toBe(quoted.id);
    expect(posted.visibility).toBe("unlisted");
    expect(posted.media_attachments).toHaveLength(1);
    expect(posted.media_attachments[0].description).toBe("A red square");
});

test("a redraft on the post's own page leaves the page with the composer open", async ({ page }) => {
    await start(page, "leaving");
    const text = newText("leaving");
    const { id, account } = await post(page, await tokenOf(page), text);
    await page.reload();
    await postWith(page, text).getByText(text).click();
    await expect(page).toHaveURL(new RegExp(`/@${account.acct}/${id}$`));

    await redraft(page, text);

    const composer = page.getByRole("dialog", { name: "New post" });
    await expect(field(composer)).toHaveText(text);
    await expect(page).toHaveURL(/\/$/);
    await expect(field(composer)).toBeFocused();
});

test("a redraft on a page opened by its address, after another, opens the composer on Home", async ({ page }) => {
    await start(page, "address");
    const text = newText("address");
    const { id, account } = await post(page, await tokenOf(page), text);
    await page.goto(`/@${account.acct}/${id}`);

    await redraft(page, text);

    await expect(field(page.getByRole("dialog", { name: "New post" }))).toHaveText(text);
    await expect(page).toHaveURL(/\/$/);
});

test.describe("when deleting fails", () => {
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    for (
        const { name, status, message, drafts } of [
            {
                name: "a refusal keeps the post and no draft",
                status: 403,
                message: "Couldn't delete the post. Try again.",
                drafts: 0,
            },
            {
                name: "no answer leaves the text in Drafts",
                status: undefined,
                message: "Couldn't confirm that the post was deleted. The draft is in Drafts.",
                drafts: 1,
            },
        ]
    ) {
        test(name, async ({ page }) => {
            await start(page, "refused");
            const text = newText("refused");
            await post(page, await tokenOf(page), text);
            await page.reload();
            await page.route("**/api/v1/statuses/*", (route) => {
                if (route.request().method() !== "DELETE") return route.continue();

                return status === undefined
                    ? route.abort()
                    : route.fulfill({ status, json: { error: "No" } });
            });

            await redraft(page, text);

            await expect(toast(page, message)).toBeVisible();
            await expect(postWith(page, text)).toBeVisible();
            await page.getByRole("button", { name: "New post" }).filter({ visible: true }).first()
                .click();
            const composer = page.getByRole("dialog", { name: "New post" });
            await expect(field(composer)).toHaveText("");
            await expect(composer.getByRole("button", { name: /^Drafts/ })).toHaveCount(drafts);
        });
    }
});
