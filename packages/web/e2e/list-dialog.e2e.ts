import type { Locator, Page } from "@playwright/test";
import { expect, newText, post, switcher, test, timelineItem, timelineMenu } from "./fixtures.ts";
import { followed, logInLister, makeList } from "./lists-fixtures.ts";
import { postWith, toast } from "./post-menu-fixtures.ts";

const dialogNamed = (page: Page, name: string): Locator =>
    page.getByRole("dialog", { name, exact: true });
const button = (scope: Page | Locator, name: string): Locator =>
    scope.getByRole("button", { name, exact: true });
const search = (dialog: Locator): Locator =>
    dialog.getByRole("searchbox", { name: "Add people you follow" });
const failure = (dialog: Locator): Locator => dialog.getByRole("alert").filter({ hasText: /./ });

/** Opens the dialog of the list `id` from its page. */
const editList = async (page: Page, id: string, title: string): Promise<Locator> => {
    await page.goto(`/lists/${id}`);
    await button(page, "Edit list").click();
    const dialog = dialogNamed(page, title);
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

    const dialog = dialogNamed(page, "Print night");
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

test("renames a list in its title, where Escape first undoes the typing, and removes its members", async ({ page, browser }) => {
    const token = await logInLister(page);
    const first = await followed(page, browser, token);
    const second = await followed(page, browser, token);
    const id = await makeList(page, token, "Kitchen", first.id, second.id);
    const dialog = await editList(page, id, "Kitchen");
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
    const renamed = dialogNamed(page, "Evening");
    await expect(renamed).toBeVisible();

    // The latest added is first.
    await button(renamed, `Remove ${second.username}`).click();
    await expect(button(renamed, `Remove ${first.username}`)).toBeFocused();
    await button(renamed, `Remove ${first.username}`).click();
    await expect(search(renamed)).toBeFocused();
    await expect(renamed.getByText("No members yet")).toBeVisible();
});

test("takes a list's people out of Home once it is hidden from it, without a reload", async ({ page, browser }) => {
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
    const dialog = dialogNamed(page, "Kitchen");
    const hide = dialog.getByRole("switch", { name: "Hide from Home" });
    await expect(hide).toHaveAccessibleDescription("Their posts also show in Home");
    await hide.check();
    await expect(hide).toHaveAccessibleDescription("Their posts show only in this list");
    await button(dialog, "Done").click();
    await switcher(page).click();
    await timelineItem(page, "Home").click();

    await expect(postWith(page, own)).toBeVisible();
    await expect(postWith(page, theirs)).toHaveCount(0);
});

test("asks before deleting a list, then lands on Lists and says it is gone", async ({ page }) => {
    const token = await logInLister(page);
    const id = await makeList(page, token, "Kitchen");
    const dialog = await editList(page, id, "Kitchen");

    await button(dialog, "Delete list…").click();
    const question = dialogNamed(page, "Delete Kitchen?");
    await expect(button(question, "Cancel")).toBeFocused();
    await button(question, "Cancel").click();
    await expect(button(dialog, "Delete list…")).toBeFocused();
    await button(dialog, "Delete list…").click();
    await button(question, "Delete list").click();

    await expect(page).toHaveURL(/\/lists$/);
    await expect(toast(page, "Kitchen deleted")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Kitchen", exact: true })).toHaveCount(0);
});

test("finds no one for a text that matches nobody followed", async ({ page }) => {
    const token = await logInLister(page);
    const id = await makeList(page, token, "Kitchen");
    const dialog = await editList(page, id, "Kitchen");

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
        const dialog = await editList(page, id, "Kitchen");
        await search(dialog).fill(author.username);

        await button(dialog, `Add ${author.username}`).click();

        await expect(failure(dialog)).toHaveText(`Couldn't add @${author.username}. Try again.`);
        await expect(button(dialog, `Add ${author.username}`)).toBeFocused();
    });

    test("a rename says so and brings the old name back", async ({ page }) => {
        const token = await logInLister(page);
        const id = await makeList(page, token, "Kitchen");
        const dialog = await editList(page, id, "Kitchen");
        const name = dialog.getByRole("textbox", { name: "Name" });
        await page.route(`**/api/v1/lists/${id}`, (route) => route.fulfill({ status: 500 }));

        await name.fill("Evening");
        await name.press("Enter");

        await expect(failure(dialog)).toHaveText("Couldn't rename the list. Try again.");
        await expect(name).toHaveValue("Kitchen");
    });

    test("members that couldn't load say so over the results, which wait for a Retry", async ({ page, browser }) => {
        const token = await logInLister(page);
        const author = await followed(page, browser, token);
        const id = await makeList(page, token, "Kitchen");
        const loads = (url: URL): boolean => url.pathname === `/api/v1/lists/${id}/accounts`;
        await page.route(loads, (route) => route.fulfill({ status: 500 }));
        const dialog = await editList(page, id, "Kitchen");
        await search(dialog).fill(author.username);
        const add = button(dialog, `Add ${author.username}`);
        await expect(add).toHaveAttribute("aria-disabled", "true");
        await expect(dialog.getByText("Couldn't load members")).toBeVisible();

        await page.unroute(loads);
        await button(dialog, "Retry").click();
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
