import type { Browser, Page } from "@playwright/test";
import {
    closeToVisitors,
    expect,
    logIn,
    newText,
    newUsername,
    post,
    test,
    tokenOf,
} from "./fixtures.ts";
import { member } from "./profile-fixtures.ts";

const phone = { width: 390, height: 800 };
const desktop = { width: 1280, height: 800 };

const button = (page: Page) => page.getByRole("button", { name: "Search", exact: true });
const field = (page: Page) => page.getByRole("combobox", { name: "Search" });
const people = (page: Page) => page.getByRole("main").getByRole("list", { name: "People" });
const tags = (page: Page) => page.getByRole("main").getByRole("list", { name: "Tags" });
const tabs = (page: Page) => page.getByRole("navigation", { name: "Kinds of results" });
const tab = (page: Page, name: string) => tabs(page).getByRole("link", { name, exact: true });
const option = (page: Page, username: string) =>
    page.getByRole("option").filter({ hasText: `@${username}` });

const random = (): string => crypto.randomUUID().slice(0, 8);

const searchPath = (q: string, type?: "people" | "posts" | "tags"): string =>
    `/explore/search?${new URLSearchParams(type === undefined ? { q } : { q, type })}`;

/** Waits until the server has indexed something that a search for `q` finds. */
const indexed = async (
    page: Page,
    type: "accounts" | "hashtags" | "statuses",
    q: string,
): Promise<void> => {
    const headers = { Authorization: `Bearer ${await tokenOf(page)}` };

    await expect.poll(async () => {
        const response = await page.request.get("/api/v2/search", {
            headers,
            params: { q, type },
        });

        return (await response.json())[type]?.length;
    }, { timeout: 20_000 }).toBeGreaterThan(0);
};

/** Another account's username, once `page`'s viewer finds it by all but its last two characters. */
const findable = async (page: Page, browser: Browser): Promise<{ name: string; part: string }> => {
    const other = await member(browser, "find");
    await other.page.context().close();

    const part = other.username.slice(0, -2);
    await indexed(page, "accounts", part);

    return { name: other.username, part };
};

/** A tag of its own, on a post by `page`'s viewer, once both can be searched for. */
const taggedPost = async (page: Page): Promise<{ tag: string; text: string }> => {
    const tag = `srch${random()}`;
    const text = newText("Searchable");
    await post(page, await tokenOf(page), `${text} #${tag}`);
    await indexed(page, "hashtags", tag);
    await indexed(page, "statuses", tag);

    return { tag, text };
};

const fitsSideways = (page: Page): Promise<boolean> =>
    page.evaluate(() =>
        document.documentElement.scrollWidth <= document.documentElement.clientWidth
    );

for (
    const [where, viewport, timeline, path] of [
        ["desktop", desktop, "Home", "/"],
        ["desktop", desktop, "Federated", "/explore/federated"],
        ["a phone", phone, "Home", "/"],
        ["a phone", phone, "Local", "/explore/local"],
    ] as const
) {
    test(`on ${where}, finds a person from ${timeline} and goes back to it`, async ({ page, browser }) => {
        await page.setViewportSize(viewport);
        await logIn(page, newUsername("searcher"));
        const { name, part } = await findable(page, browser);
        await page.goto(path);

        await button(page).click();

        await expect(field(page)).toBeFocused();

        await field(page).fill(part);
        await expect(option(page, name)).toBeVisible();
        await field(page).press("Enter");

        await expect(page).toHaveURL(searchPath(part));
        await expect(people(page)).toContainText(`@${name}`);

        await page.getByRole("link", { name: `Back to ${timeline}` }).click();

        await expect(page).toHaveURL(path);
    });
}

test("a visitor's search from the front page goes back to it", async ({ page }) => {
    await page.setViewportSize(desktop);
    await page.goto("/");
    await button(page).click();
    await field(page).fill(random());
    await field(page).press("Enter");
    await expect(page).toHaveURL(/\/explore\/search\?/);

    await page.getByRole("link", { name: "Back to Home" }).click();

    await expect(page).toHaveURL("/");
    await expect(button(page)).toBeVisible();
});

test("the arrows choose a row, typing drops the choice and Escape closes", async ({ page, browser }) => {
    await page.setViewportSize(desktop);
    await logIn(page, newUsername("keys"));
    const { name, part } = await findable(page, browser);
    await page.goto("/explore/local");
    await button(page).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.type(part);
    await expect(option(page, name)).toBeVisible();
    await expect(field(page)).not.toHaveAttribute("aria-activedescendant");

    await page.keyboard.press("ArrowDown");

    const first = page.getByRole("option").first();
    await expect(first).toHaveAttribute("aria-selected", "true");
    await expect(field(page)).toHaveAttribute(
        "aria-activedescendant",
        await first.getAttribute("id") ?? "",
    );

    await page.keyboard.press("Enter");

    await expect(page).toHaveURL(`/@${name}`);

    await page.goto("/explore/local");
    await button(page).click();
    await page.keyboard.type(part);
    await expect(option(page, name)).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await expect(field(page)).toHaveAttribute("aria-activedescendant");

    await page.keyboard.type(name.slice(part.length));

    await expect(field(page)).not.toHaveAttribute("aria-activedescendant");

    await page.keyboard.press("Enter");

    await expect(page).toHaveURL(searchPath(name));

    await page.goto("/explore/local");
    await button(page).click();
    await page.keyboard.type(part);
    await expect(option(page, name)).toBeVisible();

    await page.keyboard.press("Escape");

    await expect(page.getByRole("listbox", { name: "Suggestions" })).toBeHidden();
    // Shrunk back to the magnifier, where the input is out of reach.
    await expect(field(page)).toHaveAttribute("inert");
    await expect(button(page)).toBeFocused();
});

test("a press on the drop-down's note keeps it open, and one outside closes it", async ({ page }) => {
    await page.setViewportSize(desktop);
    await page.goto("/explore/local");
    await button(page).click();
    const note = page.getByText("People and tags show as you type.");

    await note.click();

    await expect(note).toBeVisible();
    await expect(field(page)).toBeFocused();

    // The empty margin beside the column.
    await page.mouse.click(desktop.width - 10, desktop.height - 10);

    await expect(note).toBeHidden();
    await expect(button(page)).toBeVisible();
});

test("the tabs show their kinds, and reload and Back keep them", async ({ page }) => {
    await page.setViewportSize(desktop);
    await logIn(page, newUsername("tabs"));
    const { tag, text } = await taggedPost(page);
    const article = page.getByRole("main").getByRole("article").filter({ hasText: text });
    const tagLink = tags(page).getByRole("link", { name: `#${tag}` });
    const noPeople = page.getByRole("main").getByText(/^No people match/);

    await page.goto(searchPath(tag));

    await expect(tagLink).toBeVisible();
    await expect(article).toBeVisible();

    await tab(page, "People").click();
    await expect(page).toHaveURL(searchPath(tag, "people"));
    await expect(noPeople).toContainText(tag);

    await tab(page, "Posts").click();
    await expect(page).toHaveURL(searchPath(tag, "posts"));
    await expect(article).toBeVisible();

    await tab(page, "Tags").click();
    await expect(page).toHaveURL(searchPath(tag, "tags"));
    await expect(tagLink).toBeVisible();

    await page.reload();

    await expect(tab(page, "Tags")).toHaveAttribute("aria-current", "page");
    await expect(tagLink).toBeVisible();

    for (
        const [type, name, shown] of [["posts", "Posts", article], [
            "people",
            "People",
            noPeople,
        ]] as const
    ) {
        await page.goBack();

        await expect(page).toHaveURL(searchPath(tag, type));
        await expect(tab(page, name)).toHaveAttribute("aria-current", "page");
        await expect(shown).toBeVisible();
        await expect(field(page)).toHaveValue(tag);
    }

    await page.goBack();

    await expect(page).toHaveURL(searchPath(tag));
    await expect(tab(page, "All")).toHaveAttribute("aria-current", "page");
    await expect(field(page)).toHaveValue(tag);
});

test("a pasted link to a profile here opens it", async ({ page, browser, baseURL }) => {
    await page.setViewportSize(desktop);
    await logIn(page, newUsername("paster"));
    const other = await member(browser, "linked");
    await other.page.context().close();
    await page.goto("/explore/local");
    await button(page).click();

    await field(page).fill(`${baseURL}/@${other.username}`);
    await field(page).press("Enter");

    await expect(page).toHaveURL(`/@${other.username}`);
});

test("a visitor is told what needs more text or a login, and asks only for what they may", async ({ page }) => {
    await page.setViewportSize(desktop);
    const asked: URL[] = [];
    page.on("request", (request) => {
        const url = new URL(request.url());
        if (url.pathname === "/api/v2/search") asked.push(url);
    });
    const main = page.getByRole("main");

    await page.goto(searchPath(random().slice(0, 4), "people"));

    await expect(main.getByText("Type 5 characters to find people.")).toBeVisible();

    await tab(page, "Posts").click();

    await expect(main.getByText("Log in to search posts")).toBeVisible();

    await page.goto(searchPath(`x${random()}@remote.test`));

    await expect(main.getByText("Log in to look this up")).toBeVisible();
    expect(asked.length).toBeGreaterThan(0);
    expect(
        asked.filter(({ searchParams }) =>
            searchParams.has("resolve") || searchParams.has("offset")
        ),
    ).toEqual([]);
});

test.describe("a refused search", () => {
    test.use({ ignoredConsoleErrors: [/Failed to load resource.*422/] });

    test("says why on Posts", async ({ page }) => {
        await page.setViewportSize(desktop);
        await logIn(page, newUsername("refused"));
        const q = `before:2024-02-30 ${random()}`;
        const response = await page.request.get("/api/v2/search", {
            headers: { Authorization: `Bearer ${await tokenOf(page)}` },
            params: { q, type: "statuses" },
        });
        expect(response.status()).toBe(422);
        const { error } = await response.json();

        await page.goto(searchPath(q, "posts"));

        const main = page.getByRole("main");
        await expect(main.getByText("This search doesn't work")).toBeVisible();
        await expect(main.getByText(error)).toBeVisible();
    });
});

test.describe("when search fails", () => {
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    test("says so and retries, and one failed kind leaves the others", async ({ page, browser }) => {
        await page.setViewportSize(desktop);
        await logIn(page, newUsername("failing"));
        const { name } = await findable(page, browser);
        const main = page.getByRole("main");
        await page.route("**/api/v2/search*", (route) => route.abort());

        await page.goto(searchPath(name));

        await expect(main.getByText("Couldn't search")).toBeVisible();

        await page.unroute("**/api/v2/search*");
        await main.getByRole("button", { name: "Retry" }).click();

        await expect(people(page)).toContainText(`@${name}`);

        await page.route(
            (url) =>
                url.pathname === "/api/v2/search" && url.searchParams.get("type") === "hashtags",
            (route) => route.abort(),
        );
        await page.reload();

        await expect(main.getByText("Couldn't load tags.")).toBeVisible();
        await expect(people(page)).toContainText(`@${name}`);
    });
});

test("asks to log in where visitors can't search", async ({ page }) => {
    await page.setViewportSize(desktop);
    await closeToVisitors(page);

    await page.goto(searchPath(`lino ${random()}`));

    await expect(page.getByRole("main").getByText("Log in to search")).toBeVisible();
});

test("the results and the open field fit a 320px screen at 200% text size", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    // The field has its full width at once.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await logIn(page, newUsername("narrow"));
    const { tag, text } = await taggedPost(page);
    const enlarge = () => page.addStyleTag({ content: ":root { font-size: 200%; }" });
    const main = page.getByRole("main");

    for (
        const [type, shown] of [
            [undefined, main.getByRole("article").filter({ hasText: text })],
            ["people", main.getByText(/^No people match/)],
            ["posts", main.getByRole("article").filter({ hasText: text })],
            ["tags", tags(page).getByRole("link", { name: `#${tag}` })],
        ] as const
    ) {
        await page.goto(searchPath(tag, type));
        await enlarge();

        await expect(shown).toBeVisible();
        expect(await fitsSideways(page), `the ${type ?? "all"} tab`).toBe(true);
    }

    await page.goto("/explore/local");
    await enlarge();
    await button(page).click();
    await field(page).fill(tag);

    await expect(page.getByRole("option").filter({ hasText: `#${tag}` }).first()).toBeVisible();
    await expect(field(page)).toBeInViewport({ ratio: 1 });
    expect(await fitsSideways(page), "the open field").toBe(true);
});
