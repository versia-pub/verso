import type { Locator, Page } from "@playwright/test";
import { expect, logIn, newUsername, test } from "./fixtures.ts";
import { logInLister, makeList, sideways } from "./lists-fixtures.ts";
import { boxOf } from "./media-fixtures.ts";

const column = (page: Page): Locator => page.getByRole("banner");
const nav = (page: Page): Locator => column(page).getByRole("navigation");
const link = (page: Page, name: string): Locator =>
    nav(page).getByRole("link", { name, exact: true });

/** Checks that `part` is inside the window. */
const expectInside = async (page: Page, part: Locator): Promise<void> => {
    const { x, y, width, height } = await boxOf(part);
    const window = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));

    expect(x).toBeGreaterThanOrEqual(0);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(x + width).toBeLessThanOrEqual(window.width);
    expect(y + height).toBeLessThanOrEqual(window.height);
};

/** Checks that the words of `part` take no room, and that it has them as its tooltip. */
const expectIcon = async (part: Locator, title: string | RegExp): Promise<void> => {
    await expect(part).toHaveAttribute("title", title);
    const words = part.locator(".visually-hidden-icons");
    expect((await words.boundingBox())?.width).toBeLessThanOrEqual(1);
};

test("a narrower window loses the right column, then the left one's words", async ({ page }) => {
    await page.setViewportSize({ width: 1160, height: 800 });
    await logIn(page, newUsername("columns"));
    const words = link(page, "Home").getByText("Home");

    await expect(page.getByRole("complementary")).toBeVisible();

    await page.setViewportSize({ width: 1159, height: 800 });
    await expect(page.getByRole("complementary")).toHaveCount(0);

    await page.setViewportSize({ width: 980, height: 800 });
    expect((await boxOf(words)).width).toBeGreaterThan(20);
    await expect(link(page, "Home")).not.toHaveAttribute("title");

    await page.setViewportSize({ width: 979, height: 800 });
    await expectIcon(link(page, "Home"), "Home");

    await page.setViewportSize({ width: 699, height: 800 });
    await expect(nav(page).and(page.getByRole("navigation", { name: "Main" }))).toBeHidden();
});

test.describe("with a column of icons", () => {
    test.use({ viewport: { width: 760, height: 700 } });

    test("the icons keep their names, and its menus stay in the window", async ({ page }) => {
        const username = newUsername("columns");
        await logIn(page, username);
        const account = column(page).getByRole("button", { name: new RegExp(username) });
        const server = column(page).locator("button.server-card");
        const compose = column(page).getByRole("button", { name: "New post" });

        await expectIcon(link(page, "Settings"), "Settings");
        await expectIcon(account, username);
        await expectIcon(server, /./);
        await expectIcon(compose, "New post");

        await account.click();
        await expectInside(page, page.getByRole("menu", { name: "Account" }));
        await page.keyboard.press("Escape");

        await server.click();
        await expectInside(page, column(page).getByRole("dialog"));
    });

    test("Settings has an icon for each section", async ({ page }) => {
        await logIn(page, newUsername("columns"));

        await link(page, "Settings").click();

        await expectIcon(link(page, "Appearance"), "Appearance");
        await link(page, "Back to Home").click();
        await expect(link(page, "Home")).toHaveAttribute("aria-current", "page");
    });

    test("Lists is current on a list, which has no link of its own", async ({ page }) => {
        const token = await logInLister(page);
        const id = await makeList(page, token, "Kitchen");

        await page.goto(`/lists/${id}`);

        await expect(page).toHaveTitle("Kitchen - Verso");
        await expect(nav(page).locator("[aria-current]")).toHaveText(["Lists"]);
        await expect(link(page, "Kitchen")).toHaveCount(0);
    });

    test("a visitor's Log in keeps its words", async ({ page }) => {
        await page.goto("/");

        await expectInside(
            page,
            column(page).getByRole("button", { name: "Log in" }).getByText("Log in"),
        );
    });

    test("large text leaves the page the widest column", async ({ page }) => {
        await logIn(page, newUsername("columns"));
        await page.addStyleTag({ content: ":root { font-size: 200%; }" });

        for (const width of [760, 980, 1160]) {
            await page.setViewportSize({ width, height: 700 });

            const main = await boxOf(page.getByRole("main"));
            expect(main.width, `${width}`).toBeGreaterThan((await boxOf(column(page))).width);
            expect(await sideways(page), `${width}`).toBeLessThanOrEqual(0);
        }
    });
});
