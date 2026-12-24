import type { Locator, Page } from "@playwright/test";
import { openComposer, start } from "./composer-fixtures.ts";
import { expect, newText, post, test, tokenOf } from "./fixtures.ts";
import { uploadRed } from "./media-fixtures.ts";
import { item, opener, openMenu, postWith, toast } from "./post-menu-fixtures.ts";

/** Chooses Edit in the menu of the post with `text`, and returns the composer. */
const edit = async (page: Page, text: string): Promise<Locator> => {
    await item(await openMenu(postWith(page, text)), "Edit").click();
    const composer = page.getByRole("dialog", { name: "Edit post" });
    await expect(composer).toBeVisible();

    return composer;
};

const field = (composer: Locator): Locator =>
    composer.getByRole("textbox", { name: "Write a post" });

const save = (composer: Locator): Locator =>
    composer.getByRole("button", { name: "Save", exact: true });

test("an edit opens on the post's text and warning, and saving it changes the post in the feed", async ({ page }) => {
    await start(page, "edit");
    const text = newText("before");
    await post(page, await tokenOf(page), `${text} **bold**`, {
        spoiler_text: "Careful",
        content_type: "text/markdown",
    });
    await page.reload();

    const composer = await edit(page, "Careful");
    await expect(field(composer)).toHaveText(`${text} bold`);
    await expect(composer.getByRole("textbox", { name: "Content warning" })).toHaveValue("Careful");
    await expect(composer.getByRole("heading", { name: "Edit post" })).toBeVisible();
    await expect(composer.getByRole("button", { name: "Poll" })).toHaveCount(0);
    await expect(save(composer)).toHaveAttribute("aria-disabled", "true");

    await composer.getByRole("button", { name: "Content warning" }).click();
    await field(composer).press("Control+End");
    await page.keyboard.type(" after");
    await save(composer).click();

    // Until it is hidden, the dialog shows the toast too.
    await expect(composer).toBeHidden();
    await expect(toast(page, "Post edited.")).toBeVisible();
    await expect(postWith(page, `${text} bold after`)).toBeVisible();
    await expect(postWith(page, "Careful")).toHaveCount(0);
    await expect(opener(postWith(page, text))).toBeFocused();
});

test("closing an edit keeps it, and it can be continued, started over or found in Drafts", async ({ page }) => {
    await start(page, "kept");
    const text = newText("kept");
    await post(page, await tokenOf(page), text);
    await page.reload();

    const first = await edit(page, text);
    await first.getByRole("button", { name: "Close" }).click();
    await expect(first).toBeHidden();
    const untouched = await edit(page, text);
    await expect(untouched.getByRole("button", { name: "Start over" })).toHaveCount(0);

    await field(untouched).press("Control+End");
    await page.keyboard.type(" more");
    await page.keyboard.press("Escape");
    await expect(untouched).toBeHidden();
    await page.reload();

    const other = await openComposer(page);
    await other.getByRole("button", { name: "Drafts, 1" }).click();
    await other.getByRole("button", { name: /^Edit\b.*more/ }).click();
    const kept = page.getByRole("dialog", { name: "Edit post" });
    await expect(field(kept)).toHaveText(`${text} more`);

    await kept.getByRole("button", { name: "Start over" }).click();
    await expect(field(kept)).toHaveText(text);
    await expect(field(kept)).toBeFocused();
    await expect(save(kept)).toHaveAttribute("aria-disabled", "true");
    await kept.getByRole("button", { name: "Close" }).click();
    await expect(kept).toBeHidden();

    await expect((await openComposer(page)).getByRole("button", { name: /^Drafts/ })).toHaveCount(
        0,
    );
});

test("a post's poll shows without fields, and its text can be edited", async ({ page }) => {
    await start(page, "polled");
    const token = await tokenOf(page);
    const text = newText("polled");
    const created = await page.request.post("/api/v1/statuses", {
        headers: { Authorization: `Bearer ${token}` },
        data: { status: text, poll: { options: ["Tea", "Coffee"], expires_in: 3600 } },
    });
    expect(created.ok(), await created.text()).toBe(true);
    const { id } = await created.json();
    await page.reload();

    const composer = await edit(page, text);
    await expect(composer.getByRole("list", { name: "Poll" }).getByRole("listitem"))
        .toHaveText(["Tea", "Coffee"]);
    await expect(composer.getByText("A poll can't be changed after posting.")).toBeVisible();
    await expect(composer.getByRole("button", { name: "Add media" }))
        .toHaveAttribute("aria-disabled", "true");

    await field(composer).press("Control+End");
    await page.keyboard.type(" again");
    await page.keyboard.press("Control+Enter");
    await expect(composer).toBeHidden();

    const saved = await page.request.get(`/api/v1/statuses/${id}`);
    expect((await saved.json()).poll.options.map(({ title }: { title: string }) => title))
        .toEqual(["Tea", "Coffee"]);
    await expect(postWith(page, `${text} again`)).toBeVisible();
});

test.describe("when saving fails", () => {
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    test("the composer stays open with the text and focus, and saving again works", async ({ page }) => {
        await start(page, "failed");
        const text = newText("failed");
        await post(page, await tokenOf(page), text);
        await page.reload();
        const composer = await edit(page, text);
        let answer = () => {};
        const answered = new Promise<void>((resolve) => (answer = resolve));
        await page.route("**/api/v1/statuses/*", async (route) => {
            if (route.request().method() !== "PUT") return await route.continue();

            await answered;
            await route.fulfill({ status: 422, json: { error: "Not today" } });
        });

        await field(composer).press("Control+End");
        await page.keyboard.type(" once");
        await page.keyboard.press("Control+Enter");
        await expect(composer.getByRole("button", { name: "Saving…" })).toBeVisible();
        await page.keyboard.type("lost");
        answer();

        await expect(toast(page, "Couldn't save your changes: Not today.")).toBeVisible();
        await expect(field(composer)).toHaveText(`${text} once`);
        await expect(field(composer)).toBeFocused();

        await page.unroute("**/api/v1/statuses/*");
        await save(composer).click();
        await expect(composer).toBeHidden();
        await expect(postWith(page, `${text} once`)).toBeVisible();
    });

    test("a save made with Save anyway gives focus to the text", async ({ page }) => {
        await start(page, "anyway");
        const token = await tokenOf(page);
        const text = newText("anyway");
        await post(page, token, text, { media_ids: [await uploadRed(page, token, "")] });
        await page.reload();
        const composer = await edit(page, text);
        await page.route(
            "**/api/v1/statuses/*",
            (route) =>
                route.request().method() === "PUT"
                    ? route.fulfill({ status: 422, json: { error: "Not today" } })
                    : route.continue(),
        );

        await field(composer).press("Control+End");
        await page.keyboard.type(" once");
        await save(composer).click();
        await composer.getByRole("button", { name: "Save anyway" }).click();

        await expect(toast(page, "Couldn't save your changes: Not today.")).toBeVisible();
        await expect(field(composer)).toBeFocused();
    });
});
