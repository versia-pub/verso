import type { Locator, Page } from "@playwright/test";
import {
    closeSocket,
    expect,
    newText,
    post,
    subscribed,
    switcher,
    test,
    timelineItem,
    timelineMenu,
} from "./fixtures.ts";
import { addMember, followed, logInLister, makeList, sideways } from "./lists-fixtures.ts";
import { postWith } from "./post-menu-fixtures.ts";
import { scrollTop } from "./page-scroll.ts";
import { expectAtRest } from "./refresh.ts";
import { touches } from "./touch.ts";

const phone = { width: 390, height: 800 };
const desktop = { width: 1280, height: 800 };

const lists = (page: Page) => timelineMenu(page).getByRole("group", { name: "Lists" });
const listItem = (page: Page, title: string) =>
    lists(page).getByRole("menuitemradio", { name: title, exact: true });
const newList = (page: Page) => timelineMenu(page).getByRole("menuitem", { name: "New list" });
// The hidden heading says it too.
const notFound = (page: Page) => page.getByRole("paragraph").filter({ hasText: "List not found" });

/** Clicks `locator` where it is, as Playwright's `click` would first scroll a sticky bar's page. */
const pressHere = async (page: Page, locator: Locator): Promise<void> => {
    const box = await locator.boundingBox();
    if (box === null) throw new Error("Not on screen");

    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
};

for (const [where, viewport] of [["a phone", phone], ["the desktop", desktop]] as const) {
    test.describe(`on ${where}`, () => {
        test.use({ viewport });

        test("opens a list from the timeline's menu", async ({ page, browser }) => {
            const token = await logInLister(page);
            const author = await followed(page, browser, token);
            const text = newText("in the list");
            await post(author.page, author.token, text);
            const own = newText("own post");
            await post(page, token, own);
            const id = await makeList(page, token, "Kitchen", author.id);
            await page.goto("/");

            await switcher(page).click();
            await listItem(page, "Kitchen").click();

            await expect(page).toHaveURL(new RegExp(`/lists/${id}$`));
            await expect(page).toHaveTitle("Kitchen - Verso");
            await expect(switcher(page)).toHaveAccessibleName("Timeline: Kitchen");
            await expect(postWith(page, text)).toBeVisible();
            await expect(postWith(page, own)).toHaveCount(0);
            await switcher(page).click();
            await expect(listItem(page, "Kitchen")).toBeChecked();
            await expect(listItem(page, "Kitchen")).toBeFocused();
        });

        test("makes a new list from the timeline's menu", async ({ page }) => {
            await logInLister(page);
            await page.goto("/");

            await switcher(page).click();
            await newList(page).click();

            await expect(page.getByRole("dialog", { name: "New list" })).toBeVisible();
            await expect(timelineMenu(page)).toBeHidden();
            await page.keyboard.press("Escape");
            await expect(switcher(page)).toBeFocused();
        });

        test("goes back from a search to the list it was opened on", async ({ page }) => {
            const token = await logInLister(page);
            const id = await makeList(page, token, "Kitchen");
            await page.goto(`/lists/${id}`);
            await expect(page.getByText("Add people you follow to see their posts here."))
                .toBeVisible();

            await page.getByRole("button", { name: "Search", exact: true }).click();
            const field = page.getByRole("combobox", { name: "Search" });
            await field.fill("bread");
            await field.press("Enter");
            await expect(page).toHaveURL(/\/explore\/search/);
            await page.getByRole("link", { name: "Back to Kitchen" }).click();

            await expect(page).toHaveURL(new RegExp(`/lists/${id}$`));
        });
    });
}

test("shows a member's new post as it arrives", async ({ page, browser }) => {
    const token = await logInLister(page);
    const author = await followed(page, browser, token);
    const id = await makeList(page, token, "Live", author.id);
    const ready = subscribed(page, "list", id);
    await page.goto(`/lists/${id}`);
    await ready;
    await expect(page.getByText("No posts yet")).toBeVisible();

    const text = newText("live");
    await post(author.page, author.token, text);

    await expect(postWith(page, text)).toBeVisible();
});

test.describe("after a member is added", () => {
    test.use({ viewport: phone });

    test("keeps the place on Back, and shows their older posts on a fresh open", async ({ page, browser }) => {
        const token = await logInLister(page);
        const first = await followed(page, browser, token);
        const later = await followed(page, browser, token);
        await post(first.page, first.token, "the oldest");
        const older = newText("from before");
        await post(later.page, later.token, older);
        for (let n = 1; n <= 10; n++) await post(first.page, first.token, `newer ${n}`);
        const id = await makeList(page, token, "Growing", first.id);
        const rows = page.locator(".timeline__item");
        await page.goto(`/lists/${id}`);
        await expect(rows).toHaveCount(11);
        await page.mouse.wheel(0, 500);
        await expect.poll(() => scrollTop(page)).toBeGreaterThan(400);
        const place = await scrollTop(page);

        await pressHere(page, switcher(page));
        await timelineItem(page, "Home").click();
        await expect(page).toHaveURL(/:\d+\/$/);
        await addMember(page, token, id, later.id);
        await page.goBack();

        await expect(page).toHaveURL(new RegExp(`/lists/${id}$`));
        await expect.poll(async () => Math.abs(await scrollTop(page) - place)).toBeLessThan(5);
        await expect(rows).toHaveCount(11);

        await switcher(page).click();
        await timelineItem(page, "Home").click();
        await expect(page).toHaveURL(/:\d+\/$/);
        await switcher(page).click();
        await listItem(page, "Growing").click();

        // Home has as many rows.
        await expect(page).toHaveTitle("Growing - Verso");
        await expect(rows).toHaveCount(12);
        await expect.poll(() => scrollTop(page)).toBe(0);
        await rows.nth(10).scrollIntoViewIfNeeded();
        await expect(postWith(page, older)).toBeVisible();
    });
});

test("follows the list from one to another", async ({ page, browser }) => {
    const token = await logInLister(page);
    const one = await followed(page, browser, token);
    const two = await followed(page, browser, token);
    const texts = { one: newText("first list"), two: newText("second list") };
    await post(one.page, one.token, texts.one);
    await post(two.page, two.token, texts.two);
    const first = await makeList(page, token, "First", one.id);
    const second = await makeList(page, token, "Second", two.id);
    const ready = subscribed(page, "list", second);
    await page.goto(`/lists/${first}`);
    await expect(postWith(page, texts.one)).toBeVisible();

    await switcher(page).click();
    await listItem(page, "Second").click();

    await expect(page).toHaveURL(new RegExp(`/lists/${second}$`));
    await expect(page).toHaveTitle("Second - Verso");
    await expect(switcher(page)).toHaveText("Second");
    await expect(postWith(page, texts.two)).toBeVisible();
    await expect(postWith(page, texts.one)).toHaveCount(0);
    await ready;
    const live = newText("live in the second");
    await post(two.page, two.token, live);
    await expect(postWith(page, live)).toBeVisible();
});

test("shows lists made elsewhere when the menu opens, and misses a deleted one", async ({ page }) => {
    const token = await logInLister(page);
    await page.goto("/");
    await switcher(page).click();
    await expect(timelineItem(page, "Home")).toBeFocused();
    await expect(timelineMenu(page).getByRole("separator")).toHaveCount(1);
    await page.keyboard.press("Escape");

    const id = await makeList(page, token, "<b>Elsewhere</b>");
    await switcher(page).click();
    // Deleting the list while this is asked for would answer it with a 404.
    const members = page.waitForResponse(`**/api/v1/lists/${id}/accounts*`);
    await listItem(page, "<b>Elsewhere</b>").click();
    await expect(page).toHaveURL(new RegExp(`/lists/${id}$`));
    await members;

    const deleted = await page.request.delete(`/api/v1/lists/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    expect(deleted.ok()).toBe(true);
    await switcher(page).click();

    await expect(notFound(page)).toBeVisible();
});

for (const [where, viewport] of [["a phone", phone], ["the desktop", desktop]] as const) {
    test.describe(`when the list is deleted elsewhere, on ${where}`, () => {
        // The open list's members are asked for once more, and are gone.
        test.use({ viewport, ignoredConsoleErrors: [/Failed to load resource/] });

        test("moves focus to the page as the open menu goes", async ({ page }) => {
            const token = await logInLister(page);
            const id = await makeList(page, token, "Doomed");
            await page.goto(`/lists/${id}`);
            await expect(switcher(page)).toHaveText("Doomed");
            const deleted = await page.request.delete(`/api/v1/lists/${id}`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            expect(deleted.ok()).toBe(true);

            await switcher(page).click();

            await expect(notFound(page)).toBeVisible();
            await expect(page.locator("#main")).toBeFocused();
        });
    });
}

test("says an unknown list isn't found", async ({ page }) => {
    await logInLister(page);

    await page.goto("/lists/unknown");

    await expect(notFound(page)).toBeVisible();
    await expect(page.locator("#main")).not.toBeFocused();
    await expect(page).toHaveTitle("List not found - Verso");
    await expect(page.getByRole("main").getByRole("link", { name: "Back to Home" })).toBeVisible();
});

test("asks a visitor to log in", async ({ page }) => {
    await page.goto("/lists/unknown");

    await expect(page.getByText("Log in to see your lists")).toBeVisible();
    await expect(page.getByRole("main").getByRole("button", { name: "Log in" })).toBeVisible();
});

test.describe("when the lists can't be loaded", () => {
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    test("says so, and loads them again on Retry", async ({ page }) => {
        const token = await logInLister(page);
        const id = await makeList(page, token, "Flaky");
        await closeSocket(page);
        await page.route("**/api/v1/lists", (route) => route.abort());
        await page.goto(`/lists/${id}`);
        await expect(page.getByText("Couldn’t load your lists.")).toBeVisible();

        await page.unroute("**/api/v1/lists");
        await page.getByRole("main").getByRole("button", { name: "Retry" }).click();

        await expect(switcher(page)).toHaveText("Flaky");
        await expect(page.getByRole("main").locator(".list-frame__empty")).toBeFocused();
    });
});

test.describe("pulled down on a phone", () => {
    test.use({
        viewport: phone,
        hasTouch: true,
        isMobile: true,
        ignoredConsoleErrors: [/Failed to load resource/],
    });

    test("gets the members again, and says once that it couldn't", async ({ page, browser }) => {
        const token = await logInLister(page);
        const author = await followed(page, browser, token);
        const id = await makeList(page, token, "Kitchen");
        await page.goto(`/lists/${id}`);
        const line = page.locator(".members-line p");
        await expect(line).toHaveText("No members yet");
        await expect(page.locator(".pull-refresh")).toBeAttached();
        const { drag } = await touches(page);
        const pull = () => drag([[{ x: 195, y: 250 }, { x: 195, y: 550 }]], 8, 16);
        await addMember(page, token, id, author.id);

        await pull();

        await expect(line).toHaveText(`Members: ${author.username}`);
        await expectAtRest(page);
        await page.route(
            /\/api\/v1\/(lists\/[^/]+\/accounts|timelines\/list)/,
            (route) => route.abort(),
        );

        await pull();

        const failed = page.getByText("Couldn’t refresh.");
        await expect(failed).toBeVisible();
        await expectAtRest(page);
        await expect(failed).toHaveCount(1);
    });
});

/** Makes 12 lists, and opens the last one. */
const manyLists = async (page: Page): Promise<string> => {
    const token = await logInLister(page);
    let last = "";
    for (let n = 1; n <= 12; n++) last = await makeList(page, token, `List ${n}`);
    await page.goto(`/lists/${last}`);
    await expect(switcher(page)).toHaveText("List 12");

    return last;
};

const overflowOf = (page: Page) =>
    lists(page).evaluate((element) => element.scrollHeight - element.clientHeight);

test.describe("with more lists than fit", () => {
    test.use({ viewport: { width: 1280, height: 600 } });

    test("scrolls only the lists, within the window, with the current one in view", async ({ page }) => {
        await manyLists(page);

        await switcher(page).click();

        await expect(listItem(page, "List 12")).toBeFocused();
        await expect(listItem(page, "List 12")).toBeInViewport({ ratio: 1 });
        expect(await overflowOf(page)).toBeGreaterThan(0);
        for (const label of ["Home", "Local", "Federated"]) {
            await expect(timelineItem(page, label)).toBeInViewport({ ratio: 1 });
        }
        await expect(newList(page)).toBeInViewport({ ratio: 1 });
        const box = await timelineMenu(page).boundingBox();
        const button = await switcher(page).boundingBox();
        expect(box?.y).toBeGreaterThanOrEqual((button?.y ?? 0) + (button?.height ?? 0));
        expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(600);
    });

    test("shows all of each list the arrow keys go up to", async ({ page }) => {
        await manyLists(page);
        await switcher(page).click();
        await expect(listItem(page, "List 12")).toBeFocused();

        for (let n = 11; n >= 1; n--) {
            await page.keyboard.press("ArrowUp");

            await expect(listItem(page, `List ${n}`)).toBeFocused();
            await expect(listItem(page, `List ${n}`)).toBeInViewport({ ratio: 0.99 });
        }
    });

    test("moves through every item with the arrow keys", async ({ page }) => {
        await manyLists(page);
        await switcher(page).click();
        await expect(listItem(page, "List 12")).toBeFocused();

        await page.keyboard.press("ArrowDown");
        await expect(newList(page)).toBeFocused();
        await page.keyboard.press("ArrowDown");
        await expect(timelineItem(page, "Home")).toBeFocused();
        for (let n = 0; n < 3; n++) await page.keyboard.press("ArrowDown");

        await expect(listItem(page, "List 1")).toBeFocused();
        await expect(listItem(page, "List 1")).toBeInViewport({ ratio: 1 });
        await page.keyboard.press("End");
        await expect(newList(page)).toBeFocused();
        await page.keyboard.press("ArrowUp");
        await expect(listItem(page, "List 12")).toBeInViewport({ ratio: 1 });
    });
});

test.describe("with more lists than fit a phone", () => {
    test.use({ viewport: { width: 390, height: 640 }, hasTouch: true, isMobile: true });

    test("scrolls the lists under a finger, and drags the sheet away from their top", async ({ page }) => {
        await manyLists(page);
        await switcher(page).tap();
        await expect(listItem(page, "List 12")).toBeFocused();
        await expect(timelineItem(page, "Home")).toBeInViewport({ ratio: 1 });
        await page.evaluate(() =>
            Promise.allSettled(document.getAnimations().map((a) => a.finished))
        );
        const scrolled = () => lists(page).evaluate((element) => element.scrollTop);
        const box = await lists(page).boundingBox();
        const x = (box?.x ?? 0) + (box?.width ?? 0) / 2;
        const top = (box?.y ?? 0) + 20;
        const { drag } = await touches(page);
        expect(await scrolled()).toBeGreaterThan(0);

        await drag([[{ x, y: top }, { x, y: top + 320 }]], 8, 50);

        await expect.poll(scrolled).toBe(0);
        await expect(timelineMenu(page)).toBeVisible();

        await drag([[{ x, y: top }, { x, y: top + 250 }]], 8, 50);

        await expect(timelineMenu(page)).toBeHidden();
    });
});

test.describe("with a very long title on a small phone", () => {
    test.use({ viewport: { width: 320, height: 700 }, hasTouch: true, isMobile: true });

    test("cuts one unbroken word to one line, with nothing pushed off the screen", async ({ page }) => {
        const title = "Breadandpickledplums".repeat(13).slice(0, 256);
        const token = await logInLister(page);
        const id = await makeList(page, token, title);
        await page.goto(`/lists/${id}`);
        const bar = page.locator("header.top-bar");

        await expect(switcher(page)).toHaveAccessibleName(`Timeline: ${title}`);

        const label = await switcher(page).locator("span").evaluate((element) => ({
            cut: element.scrollWidth > element.clientWidth,
            height: (element as HTMLElement).offsetHeight,
        }));
        expect(label.cut).toBe(true);
        expect(label.height).toBeLessThan(40);
        for (
            const button of [
                bar.getByRole("button", { name: "Menu" }),
                bar.getByRole("button", { name: "Search", exact: true }),
                switcher(page).locator("svg"),
            ]
        ) {
            const box = await button.boundingBox();
            expect(box?.x).toBeGreaterThanOrEqual(0);
            expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320);
        }
        expect(await sideways(page)).toBeLessThanOrEqual(0);

        await switcher(page).tap();

        await expect(listItem(page, title)).toBeVisible();
        expect(await lists(page).evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
        expect(await sideways(page)).toBeLessThanOrEqual(0);
    });
});
