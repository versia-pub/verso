import type { Locator, Page } from "@playwright/test";
import { expect, newText, post, switcher, test, timelineItem, timelineMenu } from "./fixtures.ts";
import { followed, logInLister, makeList } from "./lists-fixtures.ts";
import { postWith, toast } from "./post-menu-fixtures.ts";

const dialogNamed = (page: Page, name: string | RegExp): Locator =>
    page.getByRole("dialog", { name, exact: true });
const button = (scope: Page | Locator, name: string): Locator =>
    scope.getByRole("button", { name, exact: true });
const search = (dialog: Locator): Locator =>
    dialog.getByRole("searchbox", { name: "Add people you follow" });
/** The question before deleting "Kitchen", whose quotes hold direction marks. */
const QUESTION = /^Delete “\u2068Kitchen\u2069”\?$/;
const failure = (dialog: Locator): Locator => dialog.getByRole("alert").filter({ hasText: /./ });

/** Opens the dialog of the list `id` from its page. */
const editList = async (page: Page, id: string): Promise<Locator> => {
    await page.goto(`/lists/${id}`);
    await button(page, "Edit list").click();
    const dialog = dialogNamed(page, "Edit list");
    await expect(button(dialog, "Done")).toBeFocused();

    return dialog;
};

/** Goes to the timeline `label` without a reload. */
const switchTo = async (page: Page, label: string): Promise<void> => {
    await switcher(page).click();
    await timelineMenu(page).getByRole("menuitemradio", { name: new RegExp(`^${label}`) }).click();
};

test("makes a list, adds a person by search and shows their post on its page after Done", async ({ page, browser }) => {
    const token = await logInLister(page);
    const author = await followed(page, browser, token);
    const text = newText("from a member");
    await post(author.page, author.token, text);
    await page.goto("/lists");

    await button(page, "New list").click();
    const making = dialogNamed(page, "New list");
    const name = making.getByRole("textbox", { name: "Name" });
    await expect(name).toBeFocused();
    await name.press("Enter");
    await expect(name).toHaveAccessibleDescription("Enter a name");
    await name.fill("Print night");
    await name.press("Enter");

    const dialog = dialogNamed(page, "Edit list");
    await expect(search(dialog)).toBeFocused();
    await expect(dialog.getByText("No members yet")).toBeVisible();
    await search(dialog).fill(author.username);
    await button(dialog, `Add ${author.username}`).click();
    await expect(button(dialog, `Remove ${author.username}`)).toBeFocused();
    await button(dialog, "Done").click();

    await expect(page).toHaveURL(/\/lists\/[^/]+$/);
    await expect(page).toHaveTitle("Print night - Verso");
    await expect(postWith(page, text)).toBeVisible();
});

test("renames a list in its dialog, where Escape first undoes the typing, and removes its members", async ({ page, browser }) => {
    const token = await logInLister(page);
    const first = await followed(page, browser, token);
    const second = await followed(page, browser, token);
    const id = await makeList(page, token, "Kitchen", first.id, second.id);
    const dialog = await editList(page, id);
    const name = dialog.getByRole("textbox", { name: "Name" });

    await name.fill("Cellar");
    await name.press("Escape");
    await expect(name).toHaveValue("Kitchen");
    await expect(dialog).toBeVisible();

    await name.fill(" ");
    await name.press("Enter");
    await expect(name).toHaveValue("Kitchen");

    await name.fill("Evening");
    await name.press("Enter");
    await expect(page).toHaveTitle("Evening - Verso");

    // The latest added is first.
    await button(dialog, `Remove ${second.username}`).click();
    await expect(button(dialog, `Remove ${first.username}`)).toBeFocused();
    await button(dialog, `Remove ${first.username}`).click();
    await expect(search(dialog)).toBeFocused();
    await expect(dialog.getByText("No members yet")).toBeVisible();
});

test("takes a list's people out of Home once it stops showing there, without a reload", async ({ page, browser }) => {
    const token = await logInLister(page);
    const author = await followed(page, browser, token);
    const theirs = newText("from a member");
    await post(author.page, author.token, theirs);
    const own = newText("own post");
    await post(page, token, own);
    await makeList(page, token, "Kitchen", author.id);
    await page.goto("/");
    await expect(postWith(page, theirs)).toBeVisible();
    await switchTo(page, "Kitchen");

    await button(page, "Edit list").click();
    const dialog = dialogNamed(page, "Edit list");
    const shown = dialog.getByRole("switch", { name: "Also show in Home" });
    await expect(shown).toHaveAccessibleDescription(
        "Turn off to see their posts only in this list",
    );
    await expect(shown).toBeChecked();
    await shown.uncheck();
    await button(dialog, "Done").click();
    await switcher(page).click();
    await timelineItem(page, "Home").click();

    await expect(postWith(page, own)).toBeVisible();
    await expect(postWith(page, theirs)).toHaveCount(0);
});

test("asks before deleting a list, then lands on Lists and says it is gone", async ({ page }) => {
    const token = await logInLister(page);
    const id = await makeList(page, token, "Kitchen");
    const dialog = await editList(page, id);

    await button(dialog, "Delete list").click();
    const question = dialogNamed(page, QUESTION);
    await expect(button(question, "Cancel")).toBeFocused();
    await button(question, "Cancel").click();
    await expect(question).toHaveCount(0);
    await expect(button(dialog, "Delete list")).toBeFocused();
    await button(dialog, "Delete list").click();
    await button(question, "Delete list").click();

    await expect(page).toHaveURL(/\/lists$/);
    await expect(toast(page, "Kitchen deleted.")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Kitchen", exact: true })).toHaveCount(0);
});

test("asks in a second dialog, where Escape and a press beside it close only it", async ({ page }) => {
    const token = await logInLister(page);
    const id = await makeList(page, token, "Kitchen");
    const dialog = await editList(page, id);
    // The question is inside the dialog, and has a button of the same name.
    const remove = button(dialog, "Delete list").first();
    await remove.click();
    const question = dialogNamed(page, QUESTION);
    await expect(button(question, "Cancel")).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(remove).toBeFocused();
    // The one that Escape closed is still fading out.
    await page.keyboard.press("Enter");
    await expect(button(question, "Cancel")).toBeFocused();
    await page.mouse.click(10, 10);

    await expect(question).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await expect(remove).toBeFocused();
});

test("a dialog too tall for its window starts with focus on Close, at its top", async ({ page }) => {
    const token = await logInLister(page);
    const id = await makeList(page, token, "Kitchen");
    await page.setViewportSize({ width: 640, height: 360 });
    await page.goto(`/lists/${id}`);
    await page.addStyleTag({ content: ":root { font-size: 200%; }" });

    await button(page, "Edit list").click();
    const dialog = dialogNamed(page, "Edit list");
    const close = button(dialog, "Close").first();
    await expect(close).toBeFocused();
    await expect(close).toBeInViewport({ ratio: 1 });

    await button(dialog, "Delete list").click();
    const closeQuestion = button(dialogNamed(page, QUESTION), "Close");
    await expect(closeQuestion).toBeFocused();
    await expect(closeQuestion).toBeInViewport({ ratio: 1 });
});

test("the question's text stays clear of its buttons with large text on a small phone", async ({ page }) => {
    const token = await logInLister(page);
    const id = await makeList(page, token, "Kitchen");
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(`/lists/${id}`);
    await page.addStyleTag({ content: ":root { font-size: 200%; }" });

    await button(page, "Edit list").click();
    await button(dialogNamed(page, "Edit list"), "Delete list").click();

    const question = dialogNamed(page, QUESTION);
    const text = question.getByText("The people in it");
    const gap = async (): Promise<number> => {
        const [above, below] = await Promise.all([
            text.boundingBox(),
            button(question, "Cancel").boundingBox(),
        ]);

        return above && below ? below.y - above.y - above.height : -1;
    };
    await expect.poll(gap).toBeGreaterThanOrEqual(0);
});

test("finds no one for a text that matches nobody followed", async ({ page }) => {
    const token = await logInLister(page);
    const id = await makeList(page, token, "Kitchen");
    const dialog = await editList(page, id);

    await search(dialog).fill("zine");

    await expect(dialog.getByText(/^No one you follow matches .*zine/)).toBeVisible();
    await expect(dialog.getByRole("status").filter({ hasText: "No one found" })).toBeAttached();
});

test.describe("on a phone", () => {
    test.use({ viewport: { width: 390, height: 800 } });

    test("the top bar of Lists opens the dialog for a new list", async ({ page }) => {
        const token = await logInLister(page);
        await makeList(page, token, "Kitchen");
        await page.goto("/lists");

        await button(page, "New list").click();

        await expect(dialogNamed(page, "New list")).toBeVisible();
    });
});

test.describe("when the server refuses", () => {
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    test("a failed Add says so in the dialog and puts the button back", async ({ page, browser }) => {
        const token = await logInLister(page);
        const author = await followed(page, browser, token);
        const id = await makeList(page, token, "Kitchen");
        await page.route(`**/api/v1/lists/${id}/accounts`, async (route) => {
            if (route.request().method() === "POST") await route.fulfill({ status: 500 });
            else await route.fallback();
        });
        const dialog = await editList(page, id);
        await search(dialog).fill(author.username);

        await button(dialog, `Add ${author.username}`).click();

        await expect(failure(dialog)).toContainText(`Couldn’t add @${author.username}.`);
        await expect(button(dialog, `Add ${author.username}`)).toBeFocused();
    });

    test("a refused delete says so and can be sent again", async ({ page }) => {
        const token = await logInLister(page);
        const id = await makeList(page, token, "Kitchen");
        const list = `**/api/v1/lists/${id}`;
        await button(await editList(page, id), "Delete list").click();
        const question = dialogNamed(page, QUESTION);
        await page.route(list, (route) => route.fulfill({ status: 500 }));

        await button(question, "Delete list").click();

        await expect(failure(question)).toContainText("Couldn’t delete the list.");
        await page.unroute(list);
        await button(question, "Delete list").click();
        await expect(toast(page, "Kitchen deleted.")).toBeVisible();
    });

    test("a rename says so and brings the old name back", async ({ page }) => {
        const token = await logInLister(page);
        const id = await makeList(page, token, "Kitchen");
        const dialog = await editList(page, id);
        const name = dialog.getByRole("textbox", { name: "Name" });
        await page.route(`**/api/v1/lists/${id}`, (route) => route.fulfill({ status: 500 }));

        await name.fill("Evening");
        await name.press("Enter");

        await expect(failure(dialog)).toContainText("Couldn’t rename the list.");
        await expect(name).toHaveValue("Kitchen");
    });

    test("members that couldn't load say so over the results, which wait for a Retry", async ({ page, browser }) => {
        const token = await logInLister(page);
        const author = await followed(page, browser, token);
        const id = await makeList(page, token, "Kitchen");
        const loads = (url: URL): boolean => url.pathname === `/api/v1/lists/${id}/accounts`;
        await page.route(loads, (route) => route.fulfill({ status: 500 }));
        const dialog = await editList(page, id);
        await search(dialog).fill(author.username);
        const add = button(dialog, `Add ${author.username}`);
        await expect(add).toHaveAttribute("aria-disabled", "true");
        await expect(dialog.getByText("Couldn’t load members")).toBeVisible();

        await page.unroute(loads);
        await button(dialog, "Retry").click();
        await expect(dialog.locator(".list-people__rows")).toBeFocused();
        await add.click();

        await expect(button(dialog, `Remove ${author.username}`)).toBeVisible();
    });

    test("a list past the fiftieth isn't made, and its name stays", async ({ page }) => {
        const token = await logInLister(page);
        for (let n = 1; n <= 50; n++) await makeList(page, token, `List ${n}`);
        await page.goto("/lists");
        await button(page, "New list").click();
        const dialog = dialogNamed(page, "New list");
        const name = dialog.getByRole("textbox", { name: "Name" });
        await name.fill("One more");

        await button(dialog, "Create list").click();

        await expect(failure(dialog)).toContainText("You can have up to 50 lists");
        await expect(name).toHaveValue("One more");
    });
});
