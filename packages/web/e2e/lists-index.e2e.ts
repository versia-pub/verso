import type { Page } from "@playwright/test";
import { expect, newText, post, test } from "./fixtures.ts";
import {
    accountId,
    addMember,
    followed,
    logInLister,
    makeList,
    sideways,
} from "./lists-fixtures.ts";
import { expectAtRest, scrollY } from "./refresh.ts";
import { hold } from "./skeleton-fixtures.ts";

const phone = { width: 390, height: 800 };
const desktop = { width: 1280, height: 800 };

const MEMBERS = /\/api\/v1\/lists\/[^/]+\/accounts/;

const main = (page: Page) => page.getByRole("main");
const rows = (page: Page) => main(page).getByRole("list", { name: "Your lists" }).locator("> li");
const row = (page: Page, title: string) =>
    rows(page).filter({ has: page.getByRole("link", { name: title, exact: true }) });
const names = (page: Page, title: string) => row(page, title).locator("p");
const faces = (page: Page, title: string) => row(page, title).locator(".avatar");
const line = (page: Page) => main(page).locator(".members-line");
const listsLink = (page: Page) =>
    page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Lists" });

/** The faces in sight, and whether any is cut. */
const facesShown = (page: Page, title: string) =>
    row(page, title).locator(".list-row__faces").evaluate((box) => {
        const { top, bottom, left, right } = box.getBoundingClientRect();
        const seen = [...box.children].map((face) => face.getBoundingClientRect())
            .filter((face) => face.top < bottom - 1 && face.bottom > top + 1);

        return {
            count: seen.length,
            cut: seen.some((face) =>
                face.left < left - 1 || face.right > right + 1 || face.bottom > bottom + 1
            ),
        };
    });

const height = async (page: Page, title: string): Promise<number> =>
    (await row(page, title).boundingBox())?.height ?? 0;

const nameOfAccount = async (page: Page, username: string, name: string, token: string) => {
    const renamed = await page.request.patch("/api/v1/accounts/update_credentials", {
        headers: { Authorization: `Bearer ${token}` },
        data: { display_name: name },
    });
    expect(renamed.ok(), `${username}: ${await renamed.text()}`).toBe(true);
};

for (const [where, viewport] of [["a phone", phone], ["the desktop", desktop]] as const) {
    test.describe(`on ${where}`, () => {
        test.use({ viewport });

        test("shows each list with its members' names and faces", async ({ page, browser }) => {
            const token = await logInLister(page);
            const first = await followed(page, browser, token);
            const second = await followed(page, browser, token);
            await nameOfAccount(first.page, first.username, "Lino", first.token);
            await nameOfAccount(second.page, second.username, "", second.token);
            const me = await page.request.get("/api/v1/accounts/verify_credentials", {
                headers: { Authorization: `Bearer ${token}` },
            });
            const { id: self, username } = await me.json();
            await makeList(page, token, "Kitchen", first.id, second.id);
            const birds = await makeList(page, token, "Birds", self);
            const hidden = await page.request.put(`/api/v1/lists/${birds}`, {
                headers: { Authorization: `Bearer ${token}` },
                data: { exclusive: true },
            });
            expect(hidden.ok(), await hidden.text()).toBe(true);
            await makeList(page, token, "Empty");

            await page.goto("/lists");

            await expect(page).toHaveTitle("Lists - Verso");
            await expect(rows(page)).toHaveCount(3);
            await expect(names(page, "Kitchen"))
                .toHaveText(`Members: ${second.username} and Lino`);
            await expect(faces(page, "Kitchen")).toHaveCount(2);
            await expect(names(page, "Birds")).toHaveText(`Members: ${username}`);
            await expect(row(page, "Birds").getByText("Hidden from Home")).toBeVisible();
            await expect(row(page, "Kitchen").getByText("Hidden from Home")).toHaveCount(0);
            await expect(names(page, "Empty")).toHaveText("No members yet");
            expect(await height(page, "Empty")).toBe(await height(page, "Kitchen"));
        });

        test("shows who is in a list under its title", async ({ page, browser }) => {
            const token = await logInLister(page);
            const author = await followed(page, browser, token);
            await nameOfAccount(author.page, author.username, "Noor", author.token);
            const text = newText("under the line");
            await post(author.page, author.token, text);
            const id = await makeList(page, token, "Kitchen", author.id);
            const release = await hold(page, MEMBERS);
            await page.goto(`/lists/${id}`);
            const first = main(page).getByRole("article").filter({ hasText: text });
            await expect(first).toBeVisible();
            const before = await first.boundingBox();

            release();

            await expect(line(page)).toHaveText("Members: Noor");
            await expect(line(page).locator(".avatar")).toHaveCount(1);
            const after = await first.boundingBox();
            expect(after?.y).toBe(before?.y);
            const shown = await line(page).boundingBox();
            expect((shown?.y ?? 0) + (shown?.height ?? 0)).toBeLessThanOrEqual((after?.y ?? 0) + 1);
        });
    });
}

test("says under a title that a list has no members", async ({ page }) => {
    const token = await logInLister(page);
    const id = await makeList(page, token, "Empty");

    await page.goto(`/lists/${id}`);

    await expect(line(page)).toHaveText("No members yet");
});

test("opens a list from its row, and comes Back to the same place", async ({ page }) => {
    const token = await logInLister(page);
    for (let n = 1; n <= 20; n++) await makeList(page, token, `List ${n}`);
    await page.goto("/lists");
    await expect(rows(page)).toHaveCount(20);
    await row(page, "List 14").scrollIntoViewIfNeeded();
    await expect.poll(() => scrollY(page)).toBeGreaterThan(400);
    const place = await scrollY(page);

    // The middle of the row, which the title's link covers.
    await row(page, "List 14").click();
    await expect(page).toHaveTitle("List 14 - Verso");
    await page.goBack();

    await expect(rows(page)).toHaveCount(20);
    await expect.poll(async () => Math.abs(await scrollY(page) - place)).toBeLessThan(5);
});

test("asks only for the members of rows near the screen", async ({ page }) => {
    const token = await logInLister(page);
    for (let n = 1; n <= 50; n++) await makeList(page, token, `List ${n}`);
    const asked: string[] = [];
    page.on("request", (request) => {
        if (MEMBERS.test(request.url())) asked.push(request.url());
    });

    await page.goto("/lists");
    await expect(rows(page)).toHaveCount(50);
    await expect(names(page, "List 1")).toHaveText("No members yet");
    // Rows far off screen leave no skeleton, which would hold back every later skeleton's delay.
    await expect(main(page).locator(".skeleton")).toHaveCount(0);
    const waiting = await height(page, "List 50");

    const near = asked.length;
    expect(near).toBeGreaterThan(5);
    expect(near).toBeLessThan(20);

    await page.evaluate(() => globalThis.scrollTo(0, document.body.scrollHeight));

    await expect(names(page, "List 50")).toHaveText("No members yet");
    expect(await height(page, "List 50")).toBe(waiting);
    expect(asked.length).toBeGreaterThan(near);
    expect(asked.length).toBeLessThan(40);
});

test("keeps a row's size as its lists and members arrive", async ({ page, browser }) => {
    const token = await logInLister(page);
    const author = await followed(page, browser, token);
    await makeList(page, token, "Kitchen", author.id);
    const releaseLists = await hold(page, "**/api/v1/lists");
    const releaseMembers = await hold(page, MEMBERS);
    await page.goto("/lists");
    const placeholders = main(page).locator(".skeleton-rows__row");
    await expect(placeholders).toHaveCount(6);
    await expect(placeholders.first()).toBeVisible();
    const skeleton = await placeholders.first().boundingBox();

    releaseLists();
    await expect(row(page, "Kitchen")).toBeVisible();
    const waiting = await row(page, "Kitchen").boundingBox();
    await expect(faces(page, "Kitchen")).toHaveCount(0);
    releaseMembers();
    await expect(faces(page, "Kitchen")).toHaveCount(1);
    const loaded = await row(page, "Kitchen").boundingBox();

    expect(loaded?.height).toBe(waiting?.height);
    expect(loaded?.y).toBe(waiting?.y);
    // A skeleton row has its line above it, and a row below.
    expect(Math.abs((skeleton?.height ?? 0) - (loaded?.height ?? 0))).toBeLessThanOrEqual(0.5);
});

test.describe("when members can't be loaded", () => {
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    test("keeps the row's link, and tries again on the next visit", async ({ page }) => {
        const token = await logInLister(page);
        const id = await makeList(page, token, "Flaky");
        await page.route(MEMBERS, (route) => route.abort());
        await page.goto("/lists");
        await expect(names(page, "Flaky")).toHaveText("Couldn't load members");

        await row(page, "Flaky").getByRole("link", { name: "Flaky" }).click();
        await expect(page).toHaveURL(new RegExp(`/lists/${id}$`));
        await expect(line(page)).toHaveText("Couldn't load members");
        await page.unroute(MEMBERS);
        await listsLink(page).click();

        await expect(names(page, "Flaky")).toHaveText("No members yet");
    });
});

test("goes to the index from a list's page, and refreshes it there", async ({ page, browser }) => {
    const token = await logInLister(page);
    const id = await makeList(page, token, "Kitchen");
    await page.goto(`/lists/${id}`);
    await expect(line(page)).toBeVisible();

    await listsLink(page).click();

    await expect(page).toHaveURL(/\/lists$/);
    await expect(listsLink(page)).toHaveAttribute("aria-current", "page");
    await expect(rows(page)).toHaveCount(1);

    const elsewhere = await makeList(page, token, "Elsewhere");
    await listsLink(page).click();
    await expect(rows(page)).toHaveCount(2);
    // A click while the refresh is still going does nothing.
    await expectAtRest(page);

    const deleted = await page.request.delete(`/api/v1/lists/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    expect(deleted.ok()).toBe(true);
    await listsLink(page).click();

    await expect(rows(page)).toHaveCount(1);
    await expect(row(page, "Elsewhere")).toBeVisible();
    await expect(names(page, "Elsewhere")).toHaveText("No members yet");
    await expectAtRest(page);

    const author = await followed(page, browser, token);
    await addMember(page, token, elsewhere, author.id);
    await listsLink(page).click();

    await expect(names(page, "Elsewhere")).toHaveText(`Members: ${author.username}`);
});

test("says there are no lists yet", async ({ page }) => {
    await logInLister(page);

    await page.goto("/lists");

    await expect(page.getByText("No lists yet")).toBeVisible();
    await expect(
        page.getByText("A list is a timeline of the people you pick. Only you can see it."),
    ).toBeVisible();
});

test("asks a visitor to log in to see the lists", async ({ page }) => {
    await page.goto("/lists");

    await expect(page.getByText("Log in to see your lists")).toBeVisible();
    await expect(main(page).getByRole("button", { name: "Log in" })).toBeVisible();
});

test.describe("on a small phone", () => {
    test.use({ viewport: { width: 320, height: 700 }, hasTouch: true, isMobile: true });

    const titles = [
        ["one unbroken word", "Breadandpickledplums".repeat(13).slice(0, 256)],
        ["right-to-left words", "קבוצת האופים של יום חמישי 🥖 ".repeat(9).trim()],
        ["what looks like HTML", "<img src=x onerror=alert(1)>"],
    ] as const;

    for (const [kind, title] of titles) {
        test(`shows a title of ${kind} in full, with nothing off the screen`, async ({ page, browser }) => {
            const token = await logInLister(page);
            const author = await followed(page, browser, token);
            const self = await accountId(page, author.username);
            const id = await makeList(page, token, title, self);
            const hidden = await page.request.put(`/api/v1/lists/${id}`, {
                headers: { Authorization: `Bearer ${token}` },
                data: { exclusive: true },
            });
            expect(hidden.ok()).toBe(true);

            await page.goto("/lists");

            await expect(faces(page, title)).toHaveCount(1);
            const link = row(page, title).getByRole("link");
            await expect(link).toHaveText(title);
            expect(await link.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
            await expect(row(page, title).getByText("Hidden from Home")).toBeInViewport();
            expect(await sideways(page)).toBeLessThanOrEqual(0);

            await link.tap();
            await expect(line(page)).toContainText("Members:");
            expect(await sideways(page)).toBeLessThanOrEqual(0);
        });
    }

    test("cuts the names short of what counts the others", async ({ page, browser }) => {
        const token = await logInLister(page);
        const members: string[] = [];
        for (const name of ["Ada", "Persephone Featherstonehaugh", "קבוצת האופים", "Lino"]) {
            const person = await followed(page, browser, token);
            await nameOfAccount(person.page, person.username, name, person.token);
            members.push(person.id);
        }
        const id = await makeList(page, token, "Long", ...members);

        for (
            const [path, line] of [["/lists", "p.list-row__names"], [
                `/lists/${id}`,
                ".members-line p",
            ]]
        ) {
            await page.goto(path);
            const shown = main(page).locator(line);
            await expect(shown).toContainText("and 1 other");

            await expect.poll(() =>
                shown.evaluate((element) => {
                    const named = element.querySelector(".member-names__named");
                    const rest = element.querySelector(".member-names__rest");
                    if (named === null || rest === null) return undefined;

                    const box = element.getBoundingClientRect();
                    const end = rest.getBoundingClientRect();
                    getSelection()?.selectAllChildren(element);

                    return {
                        cut: named.scrollWidth > named.clientWidth,
                        whole: end.right <= box.right + 0.5 && end.width > 0,
                        oneLine: box.height < 2 * end.height,
                        copied: getSelection()?.toString(),
                    };
                })
            ).toEqual({
                cut: true,
                whole: true,
                oneLine: true,
                copied: "Members: Lino, קבוצת האופים, Persephone Featherstonehaugh and 1 other",
            });
            await expect(shown).toMatchAriaSnapshot(
                `- paragraph: "Members: Lino, קבוצת האופים, Persephone Featherstonehaugh and 1 other"`,
            );
            expect(await sideways(page)).toBeLessThanOrEqual(0);
        }
    });

    test("shows only whole faces", async ({ page, browser }) => {
        const token = await logInLister(page);
        const members: string[] = [];
        for (let n = 1; n <= 6; n++) members.push((await followed(page, browser, token)).id);
        await makeList(page, token, "Crowd", ...members);

        await page.goto("/lists");

        await expect(faces(page, "Crowd")).toHaveCount(6);
        await expect(names(page, "Crowd")).toContainText("and 3 others");
        expect(await facesShown(page, "Crowd")).toEqual({ count: 4, cut: false });
        expect(await sideways(page)).toBeLessThanOrEqual(0);
    });
});
