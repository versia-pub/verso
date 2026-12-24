import type { Locator, Page } from "@playwright/test";
import { start } from "./composer-fixtures.ts";
import { expect, newText, post, test, tokenOf } from "./fixtures.ts";
import { uploadRed } from "./media-fixtures.ts";
import { postWith } from "./post-menu-fixtures.ts";
import { member } from "./profile-fixtures.ts";

const histories = "**/api/v1/statuses/*/history";

type Text = {
    status: string;
    spoiler_text?: string;
    content_type?: string;
    media_ids?: string[];
    poll?: { options: string[]; expires_in: number; multiple?: boolean };
};

/** Posts the first of `texts` and edits it to each of the others, through the API. */
const posted = async (
    page: Page,
    token: string,
    texts: readonly [Text, ...Text[]],
): Promise<string> => {
    const [{ status, ...options }, ...edits] = texts;
    const { id } = await post(page, token, status, options);
    for (const data of edits) {
        const response = await page.request.put(`/api/v1/statuses/${id}`, {
            headers: { Authorization: `Bearer ${token}` },
            data,
        });
        expect(response.ok(), await response.text()).toBe(true);
    }

    return id;
};

const marker = (page: Page, text: string): Locator =>
    postWith(page, text).getByRole("button", { name: "Edited, show history" });

const historyDialog = (page: Page): Locator => page.getByRole("dialog", { name: "Edit history" });

const openHistory = async (page: Page, text: string): Promise<Locator> => {
    await marker(page, text).click();
    const dialog = historyDialog(page);
    await expect(dialog).toBeVisible();

    return dialog;
};

const versionsOf = (dialog: Locator): Locator => dialog.locator(".history-dialog__version");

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

    test("Try again loads the versions", async ({ page }) => {
        const text = await edited(page, "retried");
        await page.route(
            histories,
            (route) => route.fulfill({ status: 500, json: { error: "Not today" } }),
        );

        const dialog = await openHistory(page, text);
        await expect(dialog.getByText("Couldn't load the edit history.")).toBeVisible();
        await page.unroute(histories);
        await dialog.getByRole("button", { name: "Try again" }).click();

        await expect(versionsOf(dialog)).toHaveCount(2);
        await expect(dialog.getByRole("button", { name: "Try again" })).toHaveCount(0);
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

test("long words and code don't widen the dialog on a small screen with large text", async ({ page }) => {
    await start(page, "wide");
    const text = newText("wide");
    const status = `${text} ${"long".repeat(60)}\n\n\`\`\`\n${"code ".repeat(60)}\n\`\`\``;
    await posted(page, await tokenOf(page), [
        { status, content_type: "text/markdown" },
        { status: `${status}\n\nafter`, content_type: "text/markdown" },
    ]);
    await page.reload();
    const dialog = await openHistory(page, text);
    await expect(versionsOf(dialog)).toHaveCount(2);

    await page.setViewportSize({ width: 320, height: 640 });
    await page.addStyleTag({ content: "html { font-size: 200% }" });

    const body = dialog.getByRole("region", { name: "Versions" });
    expect(await body.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
});
