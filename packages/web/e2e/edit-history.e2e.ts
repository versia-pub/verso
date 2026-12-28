import type { Page } from "@playwright/test";
import { start } from "./composer-fixtures.ts";
import { expect, newText, test, tokenOf } from "./fixtures.ts";
import { uploadRed } from "./media-fixtures.ts";
import { postWith } from "./post-menu-fixtures.ts";
import { member } from "./profile-fixtures.ts";
import { historyDialog, marker, openHistory, posted, versionsOf } from "./edit-history-fixtures.ts";

const histories = "**/api/v1/statuses/*/history";

/** A new account with a post edited once, on its own feed. Returns the post's latest text. */
const edited = async (page: Page, prefix: string): Promise<string> => {
    await start(page, prefix);
    const text = newText(prefix);
    await posted(page, await tokenOf(page), [{ status: text }, { status: `${text} after` }]);
    await page.reload();

    return `${text} after`;
};

test("a post edited twice shows three versions, newest first, with their warnings", async ({ page }) => {
    await start(page, "thrice");
    const text = newText("thrice");
    await posted(page, await tokenOf(page), [
        { status: `${text} first` },
        { status: `${text} second`, spoiler_text: "Warned once" },
        { status: `${text} third`, spoiler_text: "Warned twice" },
    ]);
    await page.reload();

    const dialog = await openHistory(page, text);
    const versions = versionsOf(dialog);

    await expect(dialog.getByRole("heading", { level: 3 }))
        .toHaveText([/^Now · \S/, /^\s*(?!Now|Original|\s)\S/, /^Original · \S/]);
    await expect(versions).toContainText([`${text} third`, `${text} second`, `${text} first`]);
    await expect(versions.nth(0).getByText("Warned twice")).toBeVisible();
    await expect(versions.nth(1).getByText("Warned once")).toBeVisible();
    await expect(versions.nth(2).getByText("Content warning:")).toHaveCount(0);
    await expect(versions.nth(0).getByText(`${text} third`)).toBeVisible();
    await expect(dialog.getByRole("button", { name: /^(Show|Hide) post$/ })).toHaveCount(0);
    await expect(dialog.getByText("This server only has the latest version.")).toHaveCount(0);
});

test("a history too tall for its window starts with focus on Close", async ({ page }) => {
    const text = await edited(page, "tall");
    await page.setViewportSize({ width: 900, height: 500 });
    await page.addStyleTag({ content: ":root { font-size: 200%; }" });

    const dialog = await openHistory(page, text);

    await expect(dialog.getByRole("button", { name: "Close", exact: true })).toBeFocused();
});

test("every version of a post with a poll shows the options", async ({ page }) => {
    await start(page, "polled");
    const text = newText("polled");
    const poll = { options: ["Red", "Blue"], expires_in: 3600, multiple: true };
    await posted(page, await tokenOf(page), [
        { status: text, poll },
        { status: `${text} after`, poll },
    ]);
    await page.reload();

    const lists = versionsOf(await openHistory(page, text))
        .getByRole("list", { name: "Poll, multiple choices" });

    await expect(lists).toHaveCount(2);
    for (const list of await lists.all()) {
        await expect(list.getByRole("listitem")).toHaveText(["Red", "Blue"]);
    }
});
test("a dialog whose code arrives after leaving the page doesn't open", async ({ page }) => {
    const text = await edited(page, "late");
    // Opened once, so going there again needs no more code.
    await postWith(page, text).locator(".status-header__link").click();
    await expect(page).toHaveURL(/\/@/);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    const { promise: arrived, resolve: arrive } = Promise.withResolvers<void>();
    const held: string[] = [];
    await page.route("**/_web/**/*.js", async (route) => {
        held.push(route.request().url());
        await arrived;
        await route.continue();
    });

    await marker(page, text).click();
    await expect.poll(() => held.length).toBeGreaterThan(0);
    await page.goForward();
    await expect(page).toHaveURL(/\/@/);
    arrive();
    await page.evaluate(async (urls) => {
        await Promise.all(urls.map((url) => import(url)));
        // Long enough for the dialog to have opened.
        await new Promise((resolve) => setTimeout(resolve, 300));
    }, held);

    await expect(historyDialog(page)).toHaveCount(0);
});

test.describe("when loading fails", () => {
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    test("Retry loads the versions", async ({ page }) => {
        const text = await edited(page, "retried");
        await page.route(
            histories,
            (route) => route.fulfill({ status: 500, json: { error: "Not today" } }),
        );

        const dialog = await openHistory(page, text);
        await expect(dialog.getByText("Couldn't load the edit history.")).toBeVisible();
        await page.unroute(histories);
        await dialog.getByRole("button", { name: "Retry" }).click();

        await expect(versionsOf(dialog)).toHaveCount(2);
        await expect(dialog.getByRole("button", { name: "Retry" })).toHaveCount(0);
        await expect(dialog.locator(".history-dialog__versions")).toBeFocused();
    });

    test("a post that is gone says so", async ({ page }) => {
        const text = await edited(page, "gone");
        await page.route(
            histories,
            (route) => route.fulfill({ status: 404, json: { error: "Not found" } }),
        );

        const dialog = await openHistory(page, text);

        await expect(dialog.getByText("This post is no longer available.")).toBeVisible();
    });
});

test("a mention or hashtag in a version closes the dialog and opens its page", async ({ page, browser }) => {
    const friend = await member(browser, "friend");
    await start(page, "linked");
    const tag = `history${crypto.randomUUID().slice(0, 8)}`;
    const text = newText("linked");
    const status = `${text} @${friend.username} #${tag}`;
    await posted(page, await tokenOf(page), [{ status }, { status: `${status} after` }]);
    await page.reload();

    const first = await openHistory(page, text);
    await versionsOf(first).nth(1).getByRole("link", { name: `@${friend.username}` }).click();

    await expect(page).toHaveURL(new RegExp(`/@${friend.username}$`));
    await expect(first).toBeHidden();

    await page.goBack();
    const second = await openHistory(page, text);
    await versionsOf(second).nth(0).getByRole("link", { name: `#${tag}` }).click();

    await expect(page).toHaveURL(new RegExp(`/tags/${tag}$`));
    await expect(second).toBeHidden();
});

test("a picture opens above the dialog, and closing gives focus back to that version's copy", async ({ page }) => {
    await start(page, "pictured");
    const token = await tokenOf(page);
    const media_ids = [await uploadRed(page, token)];
    const text = newText("pictured");
    await posted(page, token, [
        { status: text, media_ids },
        { status: `${text} after`, media_ids },
    ]);
    await page.reload();

    const dialog = await openHistory(page, text);
    const picture = versionsOf(dialog).last().getByRole("button", { name: "A red square" });
    await expect(versionsOf(dialog).first().getByRole("button", { name: "A red square" }))
        .toBeInViewport();
    await picture.click();
    const viewer = page.getByRole("dialog", { name: "Media" });
    await expect(viewer.getByRole("button", { name: "Close" })).toBeFocused();
    await viewer.getByRole("button", { name: "Close" }).click();

    await expect(viewer).toBeHidden();
    await expect(dialog).toBeVisible();
    await expect(picture).toBeFocused();
});

test("Escape and Close shut the dialog and give focus back to the marker", async ({ page }) => {
    const text = await edited(page, "shut");

    const dialog = await openHistory(page, text);
    await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
    await page.keyboard.press("Escape");

    await expect(dialog).toBeHidden();
    await expect(marker(page, text)).toBeFocused();

    await openHistory(page, text);
    await dialog.getByRole("button", { name: "Close" }).click();

    await expect(dialog).toBeHidden();
    await expect(marker(page, text)).toBeFocused();
});

test("a visitor can open the history", async ({ page, browser }) => {
    const author = await member(browser, "open");
    const text = newText("open");
    const id = await posted(author.page, author.token, [
        { status: text },
        { status: `${text} after` },
    ]);
    await page.goto(`/@${author.username}/${id}`);

    const dialog = await openHistory(page, text);

    await expect(versionsOf(dialog)).toContainText([`${text} after`, text]);
});

test("a server with only the latest version says so", async ({ page }) => {
    const text = await edited(page, "latest");
    await page.route(histories, async (route) => {
        const response = await route.fetch();
        const versions = await response.json();
        await route.fulfill({ response, json: versions.slice(-1) });
    });

    const dialog = await openHistory(page, text);

    await expect(dialog.getByRole("heading", { level: 3 })).toHaveText([/^Now · \S/]);
    await expect(dialog.getByText("This server only has the latest version.")).toBeVisible();
});
