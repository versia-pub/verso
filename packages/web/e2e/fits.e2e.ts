import type { Locator, Page } from "@playwright/test";
import { openComposer } from "./composer-fixtures.ts";
import { openHistory, posted, versionsOf } from "./edit-history-fixtures.ts";
import {
    closeToVisitors,
    describeAs,
    expect,
    logIn,
    newText,
    newUsername,
    switcher,
    test,
    tokenOf,
} from "./fixtures.ts";
import { reloadUnreached, saveHome } from "./launch-fixtures.ts";
import { accountId, followed, logInLister, makeList, sideways } from "./lists-fixtures.ts";
import { settled } from "./media-fixtures.ts";
import { followAs, member } from "./profile-fixtures.ts";
import { HOME } from "./refresh.ts";
import { searchPath, taggedPost } from "./search-fixtures.ts";
import { freshViewer, hold, main, rows } from "./skeleton-fixtures.ts";

test.use({ viewport: { width: 320, height: 700 } });

/** Doubles the text size until the next `page.goto`. */
const enlarge = async (page: Page): Promise<void> => {
    await page.addStyleTag({ content: ":root { font-size: 200%; }" });
};

/**
 * Checks that the page doesn't scroll sideways and that no control or text in `scope` reaches past
 * the window or a box that would cut it. A name with an ellipsis, and code in its block, may.
 */
const expectFits = async (page: Page, scope: Locator, what: string): Promise<void> => {
    const scrolled = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const outside = await scope.evaluate((root) => {
        const fits = (element: Element) => {
            const { left, right } = element.getBoundingClientRect();
            const within = (start: number, end: number) =>
                left >= start - 0.5 && right <= end + 0.5;

            for (
                let up = element.parentElement;
                up && up !== document.body;
                up = up.parentElement
            ) {
                const { overflowX, textOverflow } = getComputedStyle(up);
                if (overflowX === "visible") continue;
                if (textOverflow === "ellipsis" || up.matches("pre")) return true;

                const box = up.getBoundingClientRect();
                if (!within(box.left, box.right)) return false;
            }

            return within(0, innerWidth);
        };

        return [...root.querySelectorAll("a, button, input, textarea, p, h1, h2, h3")]
            .filter((element) =>
                element.checkVisibility({ visibilityProperty: true }) &&
                // The closed search field is inert, and folded away.
                element.closest(".visually-hidden, .visually-hidden-narrow, [inert]") === null &&
                !fits(element)
            )
            .map((element) => element.getAttribute("class") || element.textContent);
    });

    expect(scrolled, `${what} scrolls sideways`).toBeLessThanOrEqual(0);
    expect(outside, `${what} is cut or reaches past the window`).toEqual([]);
};

/** Checks that no two of `parts` cover each other. */
const expectApart = async (parts: readonly Locator[]): Promise<void> => {
    const boxes = await Promise.all(parts.map(async (part) => {
        const box = await part.boundingBox();
        if (box === null) throw new Error("Not on screen");

        return box;
    }));

    for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
            const apart = a.x + a.width <= b.x || b.x + b.width <= a.x ||
                a.y + a.height <= b.y || b.y + b.height <= a.y;
            expect(apart, JSON.stringify([a, b])).toBe(true);
        }
    }
};

test.describe("on a server that hides its posts", () => {
    // The browser's line for the profile nobody has.
    test.use({ ignoredConsoleErrors: [/status of 404/] });

    test("a visitor's login prompts fit", async ({ page }) => {
        await closeToVisitors(page);

        for (const path of ["/explore/federated", "/notifications", "/@someone"]) {
            await page.goto(path);
            await enlarge(page);

            await expect(main(page).getByRole("button", { name: "Log in" })).toBeVisible();
            await expectFits(page, page.locator("body"), path);
        }
    });
});

test("a server's long title and description fit the welcome and the top bar", async ({ page }) => {
    const word = "a".repeat(80);
    await describeAs(page, { title: word, description: word });
    await page.goto("/");
    await enlarge(page);

    await expect(page.locator(".welcome__text")).toHaveText(word);
    await expectFits(page, page.locator("body"), "the welcome");

    await describeAs(page, { title: word, anonymous: [] });
    await page.goto("/");
    await enlarge(page);

    await expect(page.locator(".top-bar__title")).toHaveText(word);
    await expectFits(page, page.locator("body"), "the top bar");
});

test("a visitor's timeline switcher shows its name in full, clear of Log in", async ({ page }) => {
    await page.goto("/explore/federated");
    await enlarge(page);
    await expect(switcher(page)).toBeVisible();

    const logInButton = page.locator("header.top-bar").getByRole("button", { name: "Log in" });
    const label = await switcher(page).locator("span").evaluate((element) => ({
        cut: element.scrollWidth - element.clientWidth,
        height: element.getBoundingClientRect().height,
    }));

    await expectApart([switcher(page), logInButton]);
    expect(label.cut).toBeLessThanOrEqual(0);
    // One line, so the name isn't broken mid-word.
    expect(label.height).toBeLessThan(60);
    // Only the button's icon has room.
    await expect(logInButton.locator("svg")).toBeVisible();
    await expectFits(page, page.locator("body"), "the top bar");
});

test("the Appearance settings fit, with the text size clear of its scope", async ({ page }) => {
    await logIn(page, newUsername("looks"));

    for (const [width, size] of [[320, 100], [320, 200], [390, 150]] as const) {
        await page.setViewportSize({ width, height: 700 });
        await page.goto("/settings/appearance");
        await page.addStyleTag({ content: `:root { font-size: ${size}%; }` });

        const row = page.locator(".settings-row").filter({ hasText: "Text size" });
        await expect(row).toBeVisible();
        await expectApart([
            row.locator(".settings-row__text"),
            row.getByRole("button", { name: "Decrease text size" }),
            row.getByRole("spinbutton"),
            row.getByRole("button", { name: "Increase text size" }),
        ]);
        await expectFits(page, page.locator("body"), `Appearance at ${width}px and ${size}%`);
    }
});

test("a viewer's Home, followers and search fit", async ({ page, browser }) => {
    // The search field has its full width at once.
    await page.emulateMedia({ reducedMotion: "reduce" });
    const username = newUsername("fits");
    await logIn(page, username);
    const { tag, text } = await taggedPost(page);
    const posts = main(page).getByRole("article").filter({ hasText: text });

    await page.goto("/");
    await enlarge(page);
    await expect(posts).toBeVisible();
    // The room between each label and the next, measured before a follow adds a badge to one.
    const gaps = await page.getByRole("navigation", { name: "Main" }).getByRole("link")
        .evaluateAll((links) => {
            const labels = links.map((link) => {
                const range = document.createRange();
                range.selectNodeContents(link);

                return range.getBoundingClientRect();
            });

            return labels.slice(1).map((label, i) => label.left - (labels[i]?.right ?? 0));
        });
    expect(gaps).toHaveLength(3);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(4);

    const fan = await member(browser, "fan");
    await followAs(fan.page, fan.token, username);
    const followerRow = main(page).getByRole("listitem").filter({ hasText: `@${fan.username}` });

    for (
        const [path, shown] of [
            ["/", posts],
            [`/@${username}/followers`, followerRow.getByRole("button", { name: /^Follow/ })],
            [searchPath(tag), posts],
            [searchPath(tag, "people"), main(page).getByText(/^No people match/)],
            [searchPath(tag, "posts"), posts],
            [searchPath(tag, "tags"), main(page).getByRole("link", { name: `#${tag}` })],
        ] as const
    ) {
        await page.goto(path);
        await enlarge(page);

        await expect(shown).toBeVisible();
        await expectFits(page, page.locator("body"), path);
    }

    await page.goto("/explore/local");
    await enlarge(page);
    await page.getByRole("button", { name: "Search", exact: true }).click();
    const field = page.getByRole("combobox", { name: "Search" });
    await field.fill(tag);

    await expect(page.getByRole("option").filter({ hasText: `#${tag}` }).first()).toBeVisible();
    await expect(field).toBeInViewport({ ratio: 1 });
    await expectFits(page, page.locator("body"), "the open search field");
});

test("lists with awkward titles show them in full and fit", async ({ page, browser }) => {
    const token = await logInLister(page);
    const author = await followed(page, browser, token);
    const self = await accountId(page, author.username);
    const titles = [
        "Breadandpickledplums".repeat(13).slice(0, 256),
        "קבוצת האופים של יום חמישי 🥖 ".repeat(9).trim(),
        "<img src=x onerror=alert(1)>",
    ];
    const ids: string[] = [];
    for (const title of titles) {
        const id = await makeList(page, token, title, self);
        const hidden = await page.request.put(`/api/v1/lists/${id}`, {
            headers: { Authorization: `Bearer ${token}` },
            data: { exclusive: true },
        });
        expect(hidden.ok()).toBe(true);
        ids.push(id);
    }

    await page.goto("/lists");
    await enlarge(page);

    for (const title of titles) {
        const link = main(page).getByRole("link", { name: title, exact: true });
        await expect(link).toHaveText(title);
        expect(await link.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
    }
    await expect(main(page).getByText("Hidden from Home")).toHaveCount(titles.length);
    await expectFits(page, page.locator("body"), "/lists");

    for (const id of ids) {
        await page.goto(`/lists/${id}`);
        await enlarge(page);

        await expect(main(page).locator(".members-line")).toContainText("Members:");
        await expectFits(page, page.locator("body"), `/lists/${id}`);

        await main(page).getByRole("button", { name: "Edit list" }).click();
        const dialog = page.getByRole("dialog");
        await expect(dialog.getByRole("button", { name: /^Remove / })).toBeVisible();
        await expectFits(page, dialog, `the list dialog of /lists/${id}`);
    }
});

test("Home's placeholder rows fit", async ({ page }) => {
    await freshViewer(page);
    const release = await hold(page, `**${HOME}*`);

    await page.goto("/");
    await enlarge(page);

    await expect(rows(main(page))).toHaveCount(6);
    await expectFits(page, page.locator("body"), "the loading Home");
    // The rows hold bars, which are neither controls nor text.
    const past = await page.locator(".skeleton-rows__row *").evaluateAll((parts) =>
        parts.filter((part) => part.getBoundingClientRect().right > innerWidth).length
    );
    expect(past).toBe(0);
    release();
});

test("long words and code don't widen the edit history dialog", async ({ page }) => {
    await logIn(page, newUsername("wide"));
    const text = newText("wide");
    const status = `${text} ${"long".repeat(60)}\n\n\`\`\`\n${"code ".repeat(60)}\n\`\`\``;
    await posted(page, await tokenOf(page), [
        { status, content_type: "text/markdown" },
        { status: `${status}\n\nafter`, content_type: "text/markdown" },
    ]);
    await page.goto("/");
    await enlarge(page);

    const dialog = await openHistory(page, text);

    await expect(versionsOf(dialog)).toHaveCount(2);
    const body = dialog.getByRole("region", { name: "Versions" });
    expect(await body.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
    await expectFits(page, dialog, "the edit history");
});

test("the composer keeps Cancel, the account and Post apart", async ({ page }) => {
    await logIn(page, newUsername("large"));
    const composer = await openComposer(page);
    await enlarge(page);
    await settled(page);

    await expectApart([
        composer.getByRole("button", { name: "Cancel" }),
        composer.locator(".composer-header__picker > *"),
        composer.getByRole("button", { name: "Post", exact: true }),
    ]);
    await expectFits(page, composer, "the composer");

    await page.keyboard.type("Some words");
    await page.keyboard.press("ControlOrMeta+a");
    const toolbar = page.getByRole("toolbar", { name: "Format selection" });
    await expect(toolbar).toBeVisible();
    await settled(page);
    await expectFits(page, toolbar, "the format bubble");
});

test.describe("when the server can't be reached", () => {
    // The browser's line for each request the test fails.
    test.use({
        ignoredConsoleErrors: [
            /Failed to load resource|streaming' failed: HTTP Authentication failed/,
        ],
    });

    test("the connection toast fits", async ({ page }) => {
        await saveHome(page, newText("saved"));
        await reloadUnreached(page);

        await enlarge(page);

        const toast = page.locator(".toasts__item");
        await expect(toast).toContainText("Can’t reach");
        await settled(page);
        // Dismiss reaches past its box by its hit area, so only the words are measured.
        const cut = await toast.locator("p, .toasts__action").evaluateAll((parts) =>
            parts.filter((part) => part.scrollWidth > part.clientWidth).length
        );
        expect(cut).toBe(0);
        await expectFits(page, page.locator("body"), "the toast");
    });
});

test.describe("on a wide screen", () => {
    // The server answers a tag nobody has used with the app and a 404.
    test.use({
        viewport: { width: 1280, height: 800 },
        ignoredConsoleErrors: [/status of 404/],
    });

    test("a server's panel fits its long name, description and rules", async ({ page }) => {
        const word = "a".repeat(80);
        await describeAs(page, {
            title: word,
            description: word,
            rules: [{ id: "1", text: word, hint: word, translations: {} }],
        });
        await page.goto("/");
        await enlarge(page);

        await page.getByRole("banner").getByRole("button", { name: new RegExp(`^${word}`) })
            .click();
        const about = page.getByRole("dialog", { name: word });
        await expect(about.getByRole("listitem")).toBeVisible();
        await settled(page);

        await expectFits(page, about, "the server's panel");

        // The name alone fills a short window, and the rest has to stay in reach.
        await page.setViewportSize({ width: 1280, height: 600 });
        await about.hover();
        await page.mouse.wheel(0, 10_000);

        await expect(about.getByText(/^Verso \S+$/)).toBeInViewport();
    });

    test("a very long tag wraps, and a very long list title leaves Search in the card", async ({ page }) => {
        const tag = "long".repeat(40);

        await page.goto(`/tags/${tag}`);

        const name = main(page).getByRole("heading", { level: 1 });
        await expect(name).toHaveText(`#${tag}`);
        expect(await name.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
        expect(await name.evaluate((element) => element.clientHeight)).toBeGreaterThan(44);

        const token = await logInLister(page);
        const id = await makeList(page, token, "Breadandpickledplums".repeat(12));
        await page.goto(`/lists/${id}`);

        const search = await main(page).getByRole("button", { name: "Search", exact: true })
            .boundingBox();
        const card = await main(page).boundingBox();
        expect((search?.x ?? 0) + (search?.width ?? 0))
            .toBeLessThanOrEqual((card?.x ?? 0) + (card?.width ?? 0));
        expect(await sideways(page)).toBeLessThanOrEqual(0);
    });
});
