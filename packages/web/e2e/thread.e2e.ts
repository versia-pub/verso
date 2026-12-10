import type { Page } from "@playwright/test";
import { expect, logIn, newUsername, post, test, tokenOf } from "./fixtures.ts";

/** Logs in on a desktop-sized window and posts a root, a reply and a reply to that. */
const chain = async (page: Page): Promise<{ acct: string; ids: string[]; texts: string[] }> => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await logIn(page, newUsername("thread"));
    const token = await tokenOf(page);
    const tag = crypto.randomUUID().slice(0, 8);
    const texts = [`root ${tag}`, `reply ${tag}`, `deep ${tag}`];
    const root = await post(page, token, texts[0]);
    const reply = await post(page, token, texts[1], { in_reply_to_id: root.id });
    const deep = await post(page, token, texts[2], { in_reply_to_id: reply.id });

    return { acct: root.account.acct, ids: [root.id, reply.id, deep.id], texts };
};

test("a post's page shows what it replies to above it and the replies below, from the post", async ({ page }) => {
    const { acct, ids, texts } = await chain(page);

    await page.goto(`/@${acct}/${ids[1]}`);

    const rows = page.getByRole("article");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText(texts[0]);
    await expect(rows.nth(1)).toContainText(texts[1]);
    await expect(rows.nth(2)).toContainText(texts[2]);
});

test("a link to a post opens its page", async ({ page }) => {
    const { ids, texts } = await chain(page);

    await page.goto("/");
    await page.getByRole("link", { name: "Explore" }).first().click();
    await page.getByRole("article").filter({ hasText: texts[2] }).getByRole("link", {
        name: /ago|now|\d/,
    }).first().click();

    await expect(page).toHaveURL(new RegExp(`/${ids[2]}$`));
    await expect(page.getByRole("article")).toHaveCount(3);
});

test.describe("a missing post", () => {
    test.use({ ignoredConsoleErrors: [/status of 404/] });

    test("says so", async ({ page }) => {
        const { acct } = await chain(page);

        await page.goto(`/@${acct}/0000000000000000000000000`);

        await expect(page.getByText("This post doesn't exist, or you can't see it.")).toBeVisible();
    });
});

test("the opened post shows its audience and counts under its text, and its replies are rows", async ({ page }) => {
    const { acct, ids, texts } = await chain(page);

    await page.goto(`/@${acct}/${ids[1]}`);

    const focal = page.getByRole("article").filter({ hasText: texts[1] });
    await expect(focal.getByText("Public", { exact: true })).toBeVisible();
    await expect(focal.locator("time")).toHaveCount(1);
    await expect(focal.getByRole("link", { name: /posted/ })).toHaveCount(0);

    await focal.getByRole("button", { name: /^Favourite post/ }).click();

    await expect(focal.getByText("1 like")).toBeVisible();
    await expect(page.getByRole("article").filter({ hasText: texts[2] }).getByText("Public"))
        .toHaveCount(0);
});
