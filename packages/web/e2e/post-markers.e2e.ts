import type { Locator, Page } from "@playwright/test";
import { expect, logIn, newText, newUsername, post, test, tokenOf } from "./fixtures.ts";
import { followAs, member } from "./profile-fixtures.ts";

test.use({ viewport: { width: 1280, height: 800 } });

const audienceNames = /^(Public|Unlisted|Followers only|Mentioned people only)$/;

const postWith = (page: Page, text: string): Locator =>
    page.getByRole("main").getByRole("article").filter({ hasText: text });

test("a post that isn't public has an image in the feed that names who can see it", async ({ page }) => {
    await logIn(page, newUsername("marked"));
    const token = await tokenOf(page);
    const posts = [
        { visibility: "private", name: "Followers only" },
        { visibility: "unlisted", name: "Unlisted" },
        { visibility: "direct", name: "Mentioned people only" },
    ].map((one) => ({ ...one, text: newText(one.visibility) }));
    const open = newText("public");
    await post(page, token, open);
    for (const { text, visibility } of posts) await post(page, token, text, { visibility });

    await page.goto("/");

    for (const { text, name } of posts) {
        await expect(postWith(page, text).getByRole("img", { name, exact: true })).toBeVisible();
    }
    await expect(postWith(page, open)).toBeVisible();
    await expect(postWith(page, open).getByRole("img", { name: audienceNames })).toHaveCount(0);
});

test("a direct mention in the notifications panel has its icon on the line of its time", async ({ page, browser }) => {
    const name = newUsername("mentioned");
    await logIn(page, name);
    const other = await member(browser, "mira");
    // A direct mention by someone the reader doesn't follow is only a request.
    await followAs(page, await tokenOf(page), other.username);
    const text = newText("for you");
    await post(other.page, other.token, `@${name} ${text}`, { visibility: "direct" });

    await page.goto("/");

    const row = page.getByRole("region", { name: "Notifications" }).getByRole("listitem")
        .filter({ hasText: text });
    const icon = row.getByRole("img", { name: "Mentioned people only" });
    await expect(icon).toBeVisible();
    const marker = await icon.boundingBox();
    const time = await row.locator(".relative-time").boundingBox();
    if (marker === null || time === null) throw new Error("The row has no icon or time");
    expect(Math.abs(marker.y + marker.height / 2 - (time.y + time.height / 2))).toBeLessThan(3);
    expect(marker.x + marker.width).toBeLessThanOrEqual(time.x);
});
