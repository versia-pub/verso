import type { Browser, Locator, Page } from "@playwright/test";
import {
    closeToVisitors,
    expect,
    finishLogin,
    logIn,
    newUsername,
    post,
    test,
    tokenOf,
} from "./fixtures.ts";
import { forgetLaunch } from "./launch-fixtures.ts";

const phone = { width: 390, height: 800 };
const desktop = { width: 1280, height: 800 };

/** The switcher that shows: the phone's top bar or the desktop line has it. */
const switcher = (page: Page) => page.getByRole("button", { name: /^Timeline: / });

const item = (page: Page, label: string) =>
    page.getByRole("menu", { name: "Timelines" }).getByRole("menuitemradio", {
        name: new RegExp(`^${label}`),
    });

for (
    const [where, viewport, shows, hides] of [
        ["the phone's top bar", phone, "banner", "main"],
        ["the desktop's line above the posts", desktop, "main", "banner"],
    ] as const
) {
    test.describe(`in ${where}`, () => {
        test.use({ viewport });

        test("says Home and switches to Local", async ({ page }) => {
            await logIn(page, newUsername("switch"));
            const shown = page.getByRole(shows).getByRole("button", { name: /^Timeline: / });
            await expect(shown).toHaveAccessibleName("Timeline: Home");
            await expect(shown).toHaveText("Home");

            await shown.click();
            await item(page, "Local").click();

            await expect(page).toHaveURL(/\/explore\/local$/);
            await expect(shown).toHaveText("Local");
            await expect(page.getByRole(hides).getByRole("button", { name: /^Timeline: / }))
                .toHaveCount(0);
            await expect(page.getByRole("menu", { name: "Timelines" })).toBeHidden();
        });

        test("only closes the menu on the current timeline, also where its page isn't its own", async ({ page }) => {
            // Signed out, `/` shows Local.
            await page.goto("/");
            await expect(switcher(page)).toHaveText("Local");

            await switcher(page).click();
            await item(page, "Local").click();

            await expect(page.getByRole("menu", { name: "Timelines" })).toBeHidden();
            // A navigation to Local would be between `/` and Federated in the history.
            await switcher(page).click();
            await item(page, "Federated").click();
            await expect(page).toHaveURL(/\/explore\/federated$/);
            await page.goBack();
            await expect(page).toHaveURL(/:\d+\/$/);
        });

        test("lists only Local and Federated to a signed-out visitor", async ({ page }) => {
            await page.goto("/explore/federated");

            await switcher(page).click();

            const items = page.getByRole("menu", { name: "Timelines" }).getByRole(
                "menuitemradio",
            );
            await expect(items).toHaveText([/^\s*Local/, /^\s*Federated/]);
            await expect(item(page, "Federated")).toBeChecked();
        });
    });
}

for (const key of ["Control", "Shift"] as const) {
    test(`opens the current timeline in its own tab or window with ${key} held`, async ({ page, context }) => {
        await page.goto("/");
        await switcher(page).click();

        const opened = context.waitForEvent("page");
        await item(page, "Local").click({ modifiers: [key] });

        await expect(await opened).toHaveURL(/\/explore\/local$/);
        await expect(page).toHaveURL(/:\d+\/$/);
    });
}

test("lists Home already while the account is checked", async ({ page }) => {
    await logIn(page, newUsername("checked"));
    await forgetLaunch(page);
    const { promise: checked, resolve: check } = Promise.withResolvers<void>();
    await page.route("**/api/v1/accounts/verify_credentials", async (route) => {
        await checked;
        await route.continue();
    });
    const instance = page.waitForResponse("**/api/v2/instance");

    await page.goto("/");
    await (await instance).finished();

    await expect(page.getByText("Loading posts…")).toBeVisible();
    await expect(page).toHaveTitle("Home - Verso");
    await expect(switcher(page)).toHaveText("Home");
    await switcher(page).click();
    await expect(page.getByRole("menu", { name: "Timelines" }).getByRole("menuitemradio"))
        .toHaveCount(3);
    await page.keyboard.press("Escape");

    check();
    await expect(page.getByText("Loading posts…")).toHaveCount(0);
    await expect(switcher(page)).toHaveText("Home");
});
test.describe("when the server can't be reached", () => {
    test.use({ ignoredConsoleErrors: [/Failed to load resource/] });

    for (const path of ["/", "/explore/local"]) {
        test(`still shows on ${path}, while loading and after it failed`, async ({ page }) => {
            const { promise: failed, resolve: fail } = Promise.withResolvers<void>();
            await page.route("**/api/v2/instance", async (route) => {
                await failed;
                await route.abort();
            });

            await page.goto(path);
            await expect(page.getByText("Loading posts…")).toBeVisible();
            await expect(switcher(page)).toHaveText("Local");

            fail();
            await expect(page.getByText("Couldn't load posts", { exact: true })).toBeVisible();
            await expect(switcher(page)).toHaveText("Local");
        });
    }
});

test("works from the keyboard", async ({ page }) => {
    await logIn(page, newUsername("keys"));
    await switcher(page).focus();

    await page.keyboard.press("Enter");

    await expect(item(page, "Home")).toBeFocused();

    await page.keyboard.press("Escape");

    await expect(page.getByRole("menu", { name: "Timelines" })).toBeHidden();
    await expect(switcher(page)).toBeFocused();

    await page.keyboard.press("Space");
    await expect(item(page, "Home")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");

    await expect(page).toHaveURL(/\/explore\/local$/);
});

test("shows exactly one switcher on each side of the phone's width", async ({ page }) => {
    await page.goto("/explore/local");

    for (const width of [699, 700, 699]) {
        await page.setViewportSize({ width, height: 800 });

        await expect(switcher(page)).toHaveCount(1);
        await expect(
            page.getByRole(width < 700 ? "banner" : "main").getByRole("button", {
                name: "Timeline: Local",
            }),
        ).toBeVisible();
    }
});

test("gives way to Back and a title on a thread, and returns", async ({ page }) => {
    await page.setViewportSize(phone);
    await logIn(page, newUsername("thread"));
    const text = `switcher ${crypto.randomUUID().slice(0, 8)}`;
    await post(page, await tokenOf(page), text);
    await page.goto("/");
    const bar = page.locator("header.top-bar");
    await expect(switcher(page)).toHaveText("Home");

    await page.getByRole("article").filter({ hasText: text }).getByText(text).click();

    await expect(bar.getByRole("link", { name: "Back" })).toBeVisible();
    await expect(bar).toContainText("Post");
    await expect(switcher(page)).toHaveCount(0);

    await bar.getByRole("link", { name: "Back" }).click();

    await expect(bar.getByRole("button", { name: "Timeline: Home" })).toBeVisible();
    await expect(bar.getByRole("link", { name: "Back" })).toHaveCount(0);
});

test.describe("on a small phone", () => {
    // A phone's scrollbars overlay the page, so they take no width from the bar.
    test.use({ viewport: { width: 320, height: 700 }, hasTouch: true, isMobile: true });

    for (const width of [320, 390]) {
        for (const size of [100, 200]) {
            test(`fits the bar at ${width}px with text at ${size}%`, async ({ page }) => {
                await page.setViewportSize({ width, height: 700 });
                await page.goto("/explore/federated");
                await expect(switcher(page)).toBeVisible();
                await page.evaluate(
                    (size) => document.documentElement.style.setProperty("font-size", `${size}%`),
                    size,
                );

                const bar = page.locator("header.top-bar");
                const logInLocator = bar.getByRole("button", { name: "Log in" });
                const logInButton = await logInLocator.boundingBox();
                const button = await switcher(page).boundingBox();
                const label = await switcher(page).evaluate((element) => {
                    const text = element.querySelector("span");

                    return {
                        width: text?.clientWidth,
                        needs: text?.scrollWidth,
                        lines: text?.offsetHeight,
                    };
                });

                expect((button?.x ?? 0) + (button?.width ?? 0))
                    .toBeLessThanOrEqual(logInButton?.x ?? 0);
                expect((logInButton?.x ?? 0) + (logInButton?.width ?? 0))
                    .toBeLessThanOrEqual(width);
                expect(label.needs).toBeLessThanOrEqual(label.width ?? 0);
                // One line, so the name isn't broken mid-word.
                expect(label.lines).toBeLessThan(size * 0.3);
                // Twice the text leaves room for the button's icon only.
                await expect(logInLocator.locator("svg")).toBeVisible({ visible: size === 200 });
            });
        }
    }
});

test("is left out where posts need a login, and the bar names the server", async ({ page }) => {
    await page.setViewportSize(phone);
    let title = "";
    await page.route("**/api/v2/instance", async (route) => {
        const response = await route.fetch();
        const instance = await response.json();
        title = instance.title;
        instance.configuration.permissions.anonymous = [];
        await route.fulfill({ response, json: instance });
    });

    await page.goto("/");

    await expect(page.getByRole("heading", { name: /^Welcome to / })).toBeAttached();
    await expect(page.locator(".welcome")).toContainText(`Welcome to ${title}`);
    await expect(page.locator(".top-bar__title")).toHaveText(title);
    await expect(switcher(page)).toHaveCount(0);
});

test("pages on a phone name themselves in the bar, beside the menu", async ({ page }) => {
    await page.setViewportSize(phone);
    await logIn(page, newUsername("named"));
    const pages = [
        ["/notifications", "Notifications"],
        ["/notifications/mentions", "Notifications"],
        ["/lists", "Lists"],
        ["/bookmarks", "Bookmarks"],
    ];
    const bar = page.locator("header.top-bar");

    for (const [path, name] of pages) {
        await page.goto(path);

        await expect(bar.locator(".top-bar__title")).toHaveText(name);
        await expect(bar.getByRole("button", { name: "Menu" })).toBeVisible();
        await expect(bar.getByRole("link", { name: "Back" })).toHaveCount(0);
    }
});

test("gives way to the timeline's name where posts need a login", async ({ page }) => {
    await page.setViewportSize(phone);
    await closeToVisitors(page);

    for (const [path, name] of [["/explore/local", "Local"], ["/explore/federated", "Federated"]]) {
        await page.goto(path);

        await expect(page.locator(".top-bar__title")).toHaveText(name);
        await expect(page.getByText("Log in to see posts", { exact: true })).toBeVisible();
        await expect(switcher(page)).toHaveCount(0);
    }

    await page.setViewportSize(desktop);
    await expect(page.locator("p.timeline-name")).toHaveText("Federated");
    await expect(switcher(page)).toHaveCount(0);
});

test("shows no login prompt while a stored account is checked", async ({ page }) => {
    await logIn(page, newUsername("flash"));
    await forgetLaunch(page);
    await closeToVisitors(page);
    const { promise: checked, resolve: check } = Promise.withResolvers<void>();
    await page.route("**/api/v1/accounts/verify_credentials", async (route) => {
        await checked;
        await route.continue();
    });
    const instance = page.waitForResponse("**/api/v2/instance");

    await page.goto("/explore/local");
    await (await instance).finished();

    await expect(page.getByText("Loading posts…")).toBeVisible();
    await expect(page.getByText("Log in to see posts")).toHaveCount(0);
    await expect(switcher(page)).toHaveText("Local");
    check();
    await expect(page.getByText("Loading posts…")).toHaveCount(0);
});

test.describe("a visitor's bar on a phone", () => {
    // A phone's scrollbars overlay the page, so they take no width from the bar.
    test.use({ viewport: phone, hasTouch: true, isMobile: true });

    const bar = (page: Page) => page.locator("header.top-bar");
    const logInButton = (page: Page) => bar(page).getByRole("button", { name: "Log in" });

    /** Where the text in `element` is drawn. */
    const textBox = (element: Locator) =>
        element.evaluate((node) => {
            const range = document.createRange();
            range.selectNodeContents(node);
            const { x, width } = range.getBoundingClientRect();

            return { x, width };
        });

    /** The address of a new post, made in its own context so `page` stays signed out. */
    const newPostPath = async (browser: Browser): Promise<string> => {
        const context = await browser.newContext();
        const author = await context.newPage();
        await logIn(author, newUsername("visited"));
        const { id, account } = await post(author, await tokenOf(author), "Come in");
        await context.close();

        return `/@${account.acct}/${id}`;
    };

    test("has Log in and no Menu, with Back on a post's page", async ({ page, browser }) => {
        const path = await newPostPath(browser);

        for (const [address, back] of [["/", 0], ["/explore/federated", 0], [path, 1]] as const) {
            await page.goto(address);

            await expect(logInButton(page)).toBeVisible();
            await expect(bar(page).getByRole("button", { name: "Menu" })).toHaveCount(0);
            await expect(bar(page).getByRole("link", { name: "Back" })).toHaveCount(back);
        }
    });

    test("comes back to the post after logging in from the bar", async ({ page, browser }) => {
        const path = await newPostPath(browser);
        await page.goto(path);

        await logInButton(page).click();
        await finishLogin(page, newUsername("returning"));

        await expect(page).toHaveURL(path);
    });

    test("starts its text and ends its button on the posts' edges", async ({ page, browser }) => {
        const path = await newPostPath(browser);

        for (const address of ["/explore/federated", path]) {
            await page.goto(address);
            const button = await logInButton(page).boundingBox();

            expect((button?.x ?? 0) + (button?.width ?? 0)).toBeCloseTo(phone.width - 16, 0);
            expect(button?.height).toBe(36);
        }

        // Back comes before the title on a post's page.
        await page.goto("/explore/federated");
        const label = await textBox(switcher(page).locator("span"));
        expect(label.x).toBeCloseTo(16, 0);

        // Only the welcome of a server that hides its posts has a title without Back.
        await closeToVisitors(page);
        await page.goto("/");
        await expect(bar(page).locator(".top-bar__title")).toBeVisible();
        const title = await textBox(bar(page).locator(".top-bar__title"));
        expect(title.x).toBeCloseTo(16, 0);
    });

    test("takes a tap just above the drawn button", async ({ page }) => {
        await page.goto("/");
        await expect(logInButton(page)).toBeVisible();

        const hit = await logInButton(page).evaluate((element) => {
            const { x, y, width } = element.getBoundingClientRect();

            return element.contains(document.elementFromPoint(x + width / 2, y - 3));
        });

        expect(hit).toBe(true);
    });

    test("cuts a long title without scrolling sideways", async ({ page }) => {
        await page.route("**/api/v2/instance", async (route) => {
            const response = await route.fetch();
            const instance = await response.json();
            instance.title = "A very long server name ".repeat(5);
            instance.configuration.permissions.anonymous = [];
            await route.fulfill({ response, json: instance });
        });

        await page.goto("/");

        const title = bar(page).locator(".top-bar__title");
        await expect(title).toContainText("A very long server name");
        expect(await title.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth))
            .toBeLessThanOrEqual(phone.width);
    });

    test("shows the Menu, never Log in, while a stored account is checked", async ({ page }) => {
        await logIn(page, newUsername("stored"));
        await forgetLaunch(page);
        const { promise: checked, resolve: check } = Promise.withResolvers<void>();
        await page.route("**/api/v1/accounts/verify_credentials", async (route) => {
            await checked;
            await route.continue();
        });
        const instance = page.waitForResponse("**/api/v2/instance");

        await page.goto("/explore/local");
        await (await instance).finished();

        await expect(page.getByText("Loading posts…")).toBeVisible();
        await expect(bar(page).getByRole("button", { name: "Menu" })).toBeVisible();
        await expect(logInButton(page)).toHaveCount(0);
        check();
        await expect(page.getByText("Loading posts…")).toHaveCount(0);
        await expect(logInButton(page)).toHaveCount(0);
    });
});

test("the name in place of the switcher starts where its label did, in a row as tall", async ({ page }) => {
    await page.setViewportSize(desktop);
    await page.goto("/explore/local");
    const label = await switcher(page).getByText("Local").boundingBox();
    const row = await page.locator(".timeline-header").boundingBox();
    await closeToVisitors(page);

    await page.reload();

    const name = await page.locator("p.timeline-name").evaluate((element) => {
        const text = document.createRange();
        text.selectNodeContents(element);
        const { height } = element.getBoundingClientRect();

        return {
            x: text.getBoundingClientRect().x,
            height: height + parseFloat(getComputedStyle(element).marginBottom),
        };
    });
    expect(name.x).toBeCloseTo(label?.x ?? 0, 0);
    expect(name.height).toBeCloseTo(row?.height ?? 0, 0);
});
