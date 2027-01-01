import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { logInLister, makeList } from "./lists-fixtures.ts";
import { counted, expectAtRest, settled } from "./refresh.ts";

test.use({ viewport: { width: 1280, height: 800 } });

const nav = (page: Page) => page.getByRole("navigation", { name: "Main" });
const links = (page: Page) => nav(page).getByRole("list", { name: "Your lists" }).getByRole("link");
const link = (page: Page, name: string) => nav(page).getByRole("link", { name, exact: true });
const current = (page: Page) => nav(page).locator("[aria-current]");

test("the left column has the viewer's lists on any page, and marks only the open one", async ({ page }) => {
    const token = await logInLister(page);
    await makeList(page, token, "Kitchen");
    await makeList(page, token, "Garden");

    await page.goto("/notifications");
    await expect(links(page)).toHaveText(["Kitchen", "Garden"]);
    await expect(current(page)).toHaveText(["Notifications"]);

    await link(page, "Garden").click();
    await expect(page).toHaveTitle("Garden - Verso");
    await expect(current(page)).toHaveText(["Garden"]);

    await link(page, "Lists").click();
    await expect(current(page)).toHaveText(["Lists"]);
});

test("the left column follows a list that is made, renamed and deleted", async ({ page }) => {
    await logInLister(page);
    await page.goto("/lists");
    await expect(page.getByText("No lists yet")).toBeVisible();
    await expect(links(page)).toHaveCount(0);

    await page.getByRole("button", { name: "New list" }).click();
    await page.getByRole("dialog", { name: "New list" }).getByRole("textbox", { name: "Name" })
        .fill("Kitchen");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Edit list" });
    await dialog.getByRole("textbox", { name: "Name" }).fill("Cellar");
    await page.keyboard.press("Enter");
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(links(page)).toHaveText(["Cellar"]);

    await page.getByRole("button", { name: "Edit list" }).click();
    await dialog.getByRole("button", { name: "Delete list" }).click();
    await page.getByRole("dialog", { name: /^Delete/ }).getByRole("button", { name: "Delete list" })
        .click();
    await expect(page).toHaveURL(/\/lists$/);
    await expect(links(page)).toHaveCount(0);
});

test("the open list's link refreshes it at the top", async ({ page }) => {
    const token = await logInLister(page);
    const id = await makeList(page, token, "Kitchen");
    await page.goto(`/lists/${id}`);
    await expect(current(page)).toHaveText(["Kitchen"]);
    await settled(page);
    const requests = counted(page, `/api/v1/timelines/list/${id}`);

    await link(page, "Kitchen").click();

    await expect.poll(requests).toBe(1);
    await expectAtRest(page);
});

test.describe("when the lists can't be loaded", () => {
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    test("the left column gets them once the connection is back", async ({ page }) => {
        const token = await logInLister(page);
        await makeList(page, token, "Kitchen");
        let drop = (): void => {};
        await page.routeWebSocket(/\/api\/v1\/streaming/, (socket) => {
            const server = socket.connectToServer();
            drop = () => {
                void server.close();
                void socket.close();
            };
        });
        await page.route("**/api/v1/lists", (route) => route.fulfill({ status: 500 }));
        await page.goto("/notifications");
        await expect(link(page, "Lists")).toBeVisible();
        await settled(page);
        await expect(links(page)).toHaveCount(0);

        await page.unroute("**/api/v1/lists");
        drop();

        await expect(links(page)).toHaveText(["Kitchen"]);
    });
});
