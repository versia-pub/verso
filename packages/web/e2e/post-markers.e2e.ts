import type { Locator, Page } from "@playwright/test";
import { expect, logIn, newText, newUsername, post, test, tokenOf } from "./fixtures.ts";
import { followAs, member } from "./profile-fixtures.ts";

test.use({ viewport: { width: 1280, height: 800 } });

const audienceNames = /^(Public|Unlisted|Followers only|Mentioned people only)$/;

/** Changes the text of the status `id` through the API, as its author, the owner of `token`. */
const edit = async (page: Page, token: string, id: string, text: string): Promise<void> => {
    const response = await page.request.put(`/api/v1/statuses/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
        data: { status: text },
    });
    expect(response.ok(), await response.text()).toBe(true);
};

const postWith = (page: Page, text: string): Locator =>
    page.getByRole("main").getByRole("article").filter({ hasText: text });

const historyButton = (article: Locator): Locator =>
    article.getByRole("button", { name: "Edited, show history" });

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

test("only an edited post has a history button, which doesn't open the post", async ({ page }) => {
    await logIn(page, newUsername("edited"));
    const token = await tokenOf(page);
    const untouched = newText("untouched");
    const changed = newText("changed");
    await post(page, token, untouched);
    const { id } = await post(page, token, newText("draft"));
    await edit(page, token, id, changed);

    await page.goto("/");

    const button = historyButton(postWith(page, changed));
    await expect(button).toHaveAttribute("title", /^Edited .*\d/);
    await expect(button).toHaveAttribute("aria-haspopup", "dialog");
    await expect(postWith(page, untouched)).toBeVisible();
    await expect(historyButton(postWith(page, untouched))).toHaveCount(0);

    await button.click();

    await expect(page.getByRole("dialog", { name: "Edit history" })).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
});

test("a post's own page says who can see it in words, with Edited as the button", async ({ page }) => {
    await logIn(page, newUsername("own"));
    const token = await tokenOf(page);
    const text = newText("changed");
    const made = await post(page, token, newText("draft"), { visibility: "private" });
    await edit(page, token, made.id, text);

    // From the feed, as the server answers a direct visit to a private post with a 404.
    await page.goto("/");
    await postWith(page, text).locator(".status-header__link").click();
    await expect(page).toHaveURL(new RegExp(`/${made.id}$`));

    const article = postWith(page, text);
    await expect(article.getByText("Followers only", { exact: true })).toBeVisible();
    await expect(article.getByRole("img", { name: audienceNames })).toHaveCount(0);
    await expect(historyButton(article)).toHaveCount(1);
    await expect(historyButton(article)).toHaveText("Edited");
    const reached = () =>
        historyButton(article).evaluate((button) => {
            button.scrollIntoView({ block: "center" });
            const { left, top, width, height } = button.getBoundingClientRect();
            const x = left + width / 2;
            const middle = top + height / 2;

            return [-12, 12].map((y) => button.contains(document.elementFromPoint(x, middle + y)));
        });
    // The page's transition covers it at first.
    await expect.poll(reached).toEqual([true, true]);
});
test("a boost of an edited post has the markers of the original", async ({ page, browser }) => {
    await logIn(page, newUsername("booster"));
    const author = await member(browser, "boosted");
    const text = newText("changed");
    const made = await post(author.page, author.token, newText("draft"), {
        visibility: "unlisted",
    });
    await edit(author.page, author.token, made.id, text);
    const boosted = await page.request.post(`/api/v1/statuses/${made.id}/reblog`, {
        headers: { Authorization: `Bearer ${await tokenOf(page)}` },
    });
    expect(boosted.ok()).toBe(true);

    await page.goto("/");

    const article = postWith(page, text);
    await expect(article.getByText("You boosted")).toBeVisible();
    await expect(article.getByRole("img", { name: "Unlisted" })).toBeVisible();
    await expect(historyButton(article)).toBeVisible();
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

test("the press targets of the pencil and the time meet between them without overlapping", async ({ page }) => {
    await logIn(page, newUsername("targets"));
    const token = await tokenOf(page);
    const text = newText("changed");
    const { id } = await post(page, token, newText("draft"), { visibility: "private" });
    await edit(page, token, id, text);
    await page.goto("/");

    const hits = await historyButton(postWith(page, text)).evaluate((pencil) => {
        pencil.scrollIntoView({ block: "center" });
        const header = pencil.closest("header");
        const time = header?.querySelector(".status-header__link");
        const icon = header?.querySelector("[role='img']");
        if (!time || !icon) throw new Error("The header has no time or icon");

        const box = pencil.getBoundingClientRect();
        const x = box.left + box.width / 2;
        const y = box.top + box.height / 2;
        const at = (left: number, top: number): string => {
            const hit = document.elementFromPoint(left, top);
            if (pencil.contains(hit)) return "pencil";
            if (time.contains(hit)) return "time";

            return icon.contains(hit) ? "icon" : "other";
        };
        const iconBox = icon.getBoundingClientRect();

        return {
            // The gap is 8px, so each target has 4px of it.
            beforeHalf: at(box.right + 3, y),
            afterHalf: at(box.right + 5, y),
            top: at(x, y - 21),
            bottom: at(x, y + 21),
            // 44px from the time's start, where its target ends.
            timeEnd: at(box.right + 4 + 43, y),
            icon: at(iconBox.left + 8, y),
        };
    });

    expect(hits).toEqual({
        beforeHalf: "pencil",
        afterHalf: "time",
        top: "pencil",
        bottom: "pencil",
        timeEnd: "time",
        // It has its own tooltip, so it is above the pencil's target.
        icon: "icon",
    });
});
